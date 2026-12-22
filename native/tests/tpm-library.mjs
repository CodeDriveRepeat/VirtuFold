// Functional TPM commands only, against disposable software TPM instances.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile,writeFile,access} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
const tool=process.argv[2]||path.join(root,'.native-build/tpm-build/Release/virtufold-tpm-tool.exe');
const evidence=path.join(root,'apps/desktop/test-evidence','tpm-library-'+randomUUID());
const first=path.join(evidence,'first'),second=path.join(evidence,'second'),invalid=path.join(evidence,'invalid'),missing=path.join(evidence,'missing');
for(const dir of [first,second,invalid,missing])await mkdir(dir,{recursive:true});
const run=(cwd,args)=>promisify(execFile)(tool,args,{cwd,windowsHide:true,timeout:60000});
const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16BE(n);return b;};
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
const auth=Buffer.concat([u32(0x40000009),u16(0),Buffer.from([0]),u16(0)]);
const owner=u32(0x40000001),index=u32(0x01500020);
const payload=Buffer.from('VirtuFold persistent virtual TPM '+randomUUID());
function command(code,body,session=false){return Buffer.concat([u16(session?0x8002:0x8001),u32(body.length+10),u32(code),body]);}
async function execute(cwd,request){
 const {stdout}=await run(cwd,['--command',request.toString('hex')]);
 const response=Buffer.from(stdout.trim(),'hex');assert.ok(response.length>=10);assert.equal(response.readUInt32BE(2),response.length);return response;
}
function success(response){assert.equal(response.readUInt32BE(6),0,response.toString('hex'));}
await run(first,['--create']);await run(second,['--create']);
assert.notDeepEqual(await readFile(path.join(first,'NVChip')),await readFile(path.join(second,'NVChip')),'TPM instances must have independent manufactured state');
success(await execute(first,command(0x143,Buffer.from([1])))); // TPM2_SelfTest
const publicArea=Buffer.concat([index,u16(0x000b),u32(0x02020002),u16(0),u16(payload.length)]);
success(await execute(first,command(0x12a,Buffer.concat([owner,u32(auth.length),auth,u16(0),u16(publicArea.length),publicArea]),true)));
success(await execute(first,command(0x137,Buffer.concat([owner,index,u32(auth.length),auth,u16(payload.length),payload,u16(0)]),true)));
const read=command(0x14e,Buffer.concat([owner,index,u32(auth.length),auth,u16(payload.length),u16(0)]),true);
const response=await execute(first,read);success(response);
assert.equal(response.readUInt16BE(14),payload.length);assert.deepEqual(response.subarray(16,16+payload.length),payload);
assert.notEqual((await execute(second,read)).readUInt32BE(6),0,'Another TPM must not share this NV index');
const preserved=await readFile(path.join(first,'NVChip'));
await assert.rejects(run(first,['--create']));assert.deepEqual(await readFile(path.join(first,'NVChip')),preserved,'Provisioning must never overwrite existing state');
await assert.rejects(run(missing,['--command',read.toString('hex')]));await assert.rejects(access(path.join(missing,'NVChip')));
await writeFile(path.join(invalid,'NVChip'),'preserve corrupt state for recovery');
await assert.rejects(run(invalid,['--command',read.toString('hex')]));assert.equal(await readFile(path.join(invalid,'NVChip'),'utf8'),'preserve corrupt state for recovery');
const result={evidence,tpm2SelfTest:true,nvPersistenceAcrossProcesses:true,independentVmState:true,missingOrCorruptStateNotRegenerated:true};
await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
