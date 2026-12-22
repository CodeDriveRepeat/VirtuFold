import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {guestRebootEvidence,hardwareColdBootEvidence} from '../../../native/tests/reboot-evidence.mjs';
test('reboot qualification rejects cold continuation, host resets and interrupted installations',async t=>{
 const directory=await mkdtemp(path.join(tmpdir(),'virtufold-reboot-proof-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const id='owned',file=path.join(directory,'boot-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.ndjson');
 const save=async({installation=true,guest=true,reason='guest-reset',exit=0,power=true,gap=1000}={})=>writeFile(file,[{id,phase:'launch',installation,powerRequestActive:power},{id,event:'RESET',guest,reason},{id,phase:'exit',code:exit,signal:exit===null?'SIGTERM':null}].map((row,index)=>JSON.stringify({at:new Date(index*gap).toISOString(),...row})).join('\n')+'\n');
 await assert.rejects(guestRebootEvidence(directory,id),/No completed/);
 for(const invalid of [{installation:false},{guest:false},{reason:'guest-panic'},{exit:null},{power:false},{gap:3600000}]){await save(invalid);await assert.rejects(guestRebootEvidence(directory,id),/No completed/);}
 await save();const proof=await guestRebootEvidence(directory,id);assert.equal(proof[0].resets,1);assert.match(proof[0].sha256,/^[a-f0-9]{64}$/);
 await assert.rejects(guestRebootEvidence(directory,'another'),/No completed/);
});
test('hardware cold boot requires new completed VM processes without ISO and ordered shutdown',async t=>{
 const directory=await mkdtemp(path.join(tmpdir(),'virtufold-cold-proof-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const id='owned',first=path.join(directory,'boot-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.ndjson'),cold=path.join(directory,'boot-bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee.ndjson');
 async function journal(file,{pid,installation,start=0,continued=false}){const rows=[{phase:'launch',pid,installation,continued,controller:'sata',accelerator:'whpx',variableTransport:'pio',powerRequestActive:true},...(installation?[{event:'RESET',guest:true,reason:'guest-reset'}]:[]),{event:'SHUTDOWN',guest:true,reason:'guest-shutdown'},{phase:'exit',code:0,signal:null}];await writeFile(file,rows.map((row,index)=>JSON.stringify({id,at:new Date(start+index*1000).toISOString(),...row})).join('\n'));}
 await journal(first,{pid:100,installation:true});await assert.rejects(hardwareColdBootEvidence(directory,id));
 for(const bad of [{pid:100},{installation:true},{start:0},{continued:true}]){await journal(cold,{pid:200,installation:false,start:10000,...bad});await assert.rejects(hardwareColdBootEvidence(directory,id));}
 await journal(cold,{pid:200,installation:false,start:10000});const proof=await hardwareColdBootEvidence(directory,id);assert.equal(proof.firstPid,100);assert.equal(proof.coldPid,200);assert.equal(proof.installationIsoAttached,false);
});
