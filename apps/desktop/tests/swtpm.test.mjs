import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,unlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {provisionSwtpm,checkSwtpmState,removeSwtpm} from '../scripts/swtpm.mjs';
test('swtpm provisioning reuses owned state and never regenerates missing or incomplete state',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'vf-swtpm-'));t.after(()=>rm(dir,{recursive:true,force:true}));const id=randomUUID();let calls=0;
 const status={available:true,backend:'swtpm',tool:'fixture-setup',emulator:'fixture-emulator'};
 const provision=async(_,args)=>{calls++;assert.ok(args.includes('--not-overwrite'));assert.ok(!args.includes('--overwrite'));await writeFile(path.join(dir,'tpm-state/tpm2-00.permall'),'preserved state');};
 await provisionSwtpm(dir,id,status,provision);await checkSwtpmState(dir,id);await provisionSwtpm(dir,id,status,provision);assert.equal(calls,1);
 await assert.rejects(removeSwtpm(dir,randomUUID()),/ownership/);assert.equal(await readFile(path.join(dir,'tpm-state/tpm2-00.permall'),'utf8'),'preserved state');
 await mkdir(path.join(dir,'tpm-state/.active'));await assert.rejects(removeSwtpm(dir,id),/active/);await rm(path.join(dir,'tpm-state/.active'),{recursive:true});
 await unlink(path.join(dir,'tpm-state/tpm2-00.permall'));await assert.rejects(provisionSwtpm(dir,id,status,provision),/will not be regenerated/);assert.equal(calls,1);
 await removeSwtpm(dir,id);
 await assert.rejects(provisionSwtpm(dir,id,status,async()=>{throw Error('interrupted');}),/interrupted/);
 await assert.rejects(provisionSwtpm(dir,id,status,provision),/incomplete/);assert.equal(calls,1);
});
