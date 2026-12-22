import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,unlink,access,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {nativeTpmStatus,provisionTpm,checkTpmState,removeTpm,tpmArgs} from '../scripts/tpm.mjs';

test('TPM ownership survives disable/re-enable and rejects replacement or wrong-owner deletion',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'virtufold-tpm-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const id=randomUUID();let manufactures=0;
 const status={available:true,tool:'fixture'};
 const run=async(binary,args,options)=>{manufactures++;assert.deepEqual(args,['--create']);assert.equal(options.cwd,dir);await writeFile(path.join(dir,'NVChip'),Buffer.alloc(16384,42));};
 await provisionTpm(dir,id,status,run);await checkTpmState(dir,id);
 assert.deepEqual(await tpmArgs(dir,id,{tpm:'none'},'unused','unused'),[]);
 await provisionTpm(dir,id,status,run);assert.equal(manufactures,1,'Re-enabling reuses keys');
 await assert.rejects(removeTpm(dir,randomUUID()),/ownership/);
 await assert.rejects(checkTpmState(dir,randomUUID()),/another VM/);
 await unlink(path.join(dir,'NVChip'));
 await assert.rejects(provisionTpm(dir,id,status,run),/will not be regenerated/);assert.equal(manufactures,1);
 await removeTpm(dir,id);await assert.rejects(access(path.join(dir,'tpm.json')));
});

test('orphaned, malformed and interrupted TPM state is retained for recovery',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'virtufold-tpm-recovery-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const id=randomUUID(),status={available:true,tool:'fixture'};
 await writeFile(path.join(dir,'NVChip'),'preserve me');
 await assert.rejects(provisionTpm(dir,id,status),/Unowned/);
 assert.equal(await readFile(path.join(dir,'NVChip'),'utf8'),'preserve me');
 await unlink(path.join(dir,'NVChip'));
 await assert.rejects(provisionTpm(dir,id,status,async()=>{throw Error('interrupted');}),/interrupted/);
 await assert.rejects(provisionTpm(dir,id,status,async()=>{throw Error('must not manufacture again');}),/incomplete/);
 await writeFile(path.join(dir,'tpm.json'),JSON.stringify({version:1,owner:id,ready:true}));
 await writeFile(path.join(dir,'NVChip'),'invalid');
 await assert.rejects(checkTpmState(dir,id),/invalid TPM/);
 assert.equal(await readFile(path.join(dir,'NVChip'),'utf8'),'invalid');
 await assert.rejects(removeTpm(dir,undefined),/ownership/);
});

test('native TPM capability requires matching QEMU backend and helper ABI',async t=>{
 const runtime=await mkdtemp(path.join(tmpdir(),'virtufold-tpm-runtime-'));
 t.after(()=>rm(runtime,{recursive:true,force:true}));
 for(const file of ['virtufold-tpm.dll','virtufold-tpm-tool.exe'])await writeFile(path.join(runtime,file),'fixture');
 assert.equal((await nativeTpmStatus(runtime,'qemu',async()=>({stdout:'emulator'}),'win32')).available,false);
 assert.equal((await nativeTpmStatus(runtime,'qemu',async(binary)=>({stdout:binary==='qemu'?'virtufold':'VirtuFold native TPM 2.0 ABI 2'}),'win32')).available,false);
 const supported=await nativeTpmStatus(runtime,'qemu',async(binary)=>({stdout:binary==='qemu'?'virtufold':'VirtuFold native TPM 2.0 ABI 1'}),'win32');
 assert.equal(supported.available,true);
 assert.equal((await nativeTpmStatus(runtime,'qemu',undefined,'linux')).available,false);
});
