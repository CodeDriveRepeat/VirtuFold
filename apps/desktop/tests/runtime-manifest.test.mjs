import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {verifyRuntime} from '../scripts/runtime-manifest.mjs';
test('native packaging verifies every payload digest and rejects path escape, aliases and missing TPM',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-manifest-'));
 try{
  const manifest={version:1,platform:'win32',arch:'x64',qemuVersion:'11.2.0',nativeTpmAbi:1,display:'gtk',secureBoot:{model:'uefi-vars-x64',code:'share/virtufold-secure-code.fd',template:'share/virtufold-secure-vars.json',firmwareFixes:['virt-mm-snp-probe-guard']},files:{}};
  for(const file of ['qemu-system-x86_64.exe','qemu-img.exe','virtufold-tpm.dll','virtufold-tpm-tool.exe','gdk-pixbuf-query-loaders.exe','share/edk2-x86_64-code.fd','share/edk2-i386-vars.fd','share/virtufold-secure-code.fd','share/virtufold-secure-vars.json']){
   await mkdir(path.dirname(path.join(root,file)),{recursive:true});await writeFile(path.join(root,file),'fixture');manifest.files[file]={bytes:7,sha256:createHash('sha256').update('fixture').digest('hex')};
  }
  const save=()=>writeFile(path.join(root,'virtufold-runtime.json'),JSON.stringify(manifest));await save();assert.equal((await verifyRuntime(root)).files,9);
  delete manifest.secureBoot.firmwareFixes;await save();await assert.rejects(verifyRuntime(root),/warm-reset fix/);manifest.secureBoot.firmwareFixes=['virt-mm-snp-probe-guard'];await save();
  await writeFile(path.join(root,'virtufold-tpm.dll'),'changed');await assert.rejects(verifyRuntime(root),/checksum mismatch/);await writeFile(path.join(root,'virtufold-tpm.dll'),'fixture');
  manifest.files['../outside']=manifest.files['qemu-img.exe'];await save();await assert.rejects(verifyRuntime(root),/Unsafe/);delete manifest.files['../outside'];
  for(const alias of ['qemu-img.exe.','share/aux.bin','qemu-img.exe ']){manifest.files[alias]=manifest.files['qemu-img.exe'];await save();await assert.rejects(verifyRuntime(root),/Unsafe/);delete manifest.files[alias];}
  manifest.files['QEMU-IMG.EXE']=manifest.files['qemu-img.exe'];await save();await assert.rejects(verifyRuntime(root),/duplicate/);delete manifest.files['QEMU-IMG.EXE'];
  delete manifest.files['virtufold-tpm.dll'];await save();await assert.rejects(verifyRuntime(root),/Incomplete native runtime/);
 }finally{await rm(root,{recursive:true,force:true});}
});
