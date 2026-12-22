import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {guestRequirements,validateWindows11,windows11CoreFiles} from '../scripts/firmware.mjs';
test('Windows 11 requires guest acceptance tied to unchanged core files and an actual matching TPM backend',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-win11-gate-'));t.after(()=>rm(root,{recursive:true,force:true}));await mkdir(path.join(root,'share'));
 const files={};for(const file of [...windows11CoreFiles,'virtufold-tpm-tool.exe']){const data=Buffer.from('fixture '+file);await writeFile(path.join(root,file),data);files[file]={bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')};}
 const manifest={version:1,nativeTpmAbi:1,secureBoot:{model:'uefi-vars-x64',code:'share/virtufold-secure-code.fd',template:'share/virtufold-secure-vars.json',firmwareFixes:['virt-mm-snp-probe-guard']},files};
 const save=()=>writeFile(path.join(root,'virtufold-runtime.json'),JSON.stringify(manifest));await save();
 const binary=path.join(root,'qemu-system-x86_64.exe');let abi='VirtuFold native TPM 2.0 ABI 1';
 const run=async(file,args)=>({stdout:args[0]==='-device'?'name "uefi-vars-x64"':args[0]==='-tpmdev'?'virtufold':abi,stderr:''});
 const requirements=()=>guestRequirements(binary,run,{platform:'win32'});
 assert.equal((await requirements()).windows11.available,false);
 manifest.windows11InstallationVerified=true;await save();assert.equal((await requirements()).windows11.available,false,'A boolean alone must never qualify Windows 11');
 manifest.windows11Acceptance={version:1,secureBoot:true,tpm2Ready:true,guestDesktopLogin:true,guestReboot:true,installedOsBootWithoutIso:true,controller:'sata',accelerators:['whpx'],evidenceSha256:'a'.repeat(64),files:Object.fromEntries(windows11CoreFiles.map(name=>[name,files[name].sha256]))};await save();
 assert.equal((await requirements()).windows11.available,true);assert.deepEqual((await requirements()).windows11.accelerators,['whpx']);
 delete manifest.windows11Acceptance.guestReboot;await save();assert.equal((await requirements()).windows11.available,false,'Cold boot evidence cannot substitute for a guest-requested reboot');manifest.windows11Acceptance.guestReboot=true;await save();
 abi='Unsupported ABI';assert.equal((await requirements()).windows11.available,false);abi='VirtuFold native TPM 2.0 ABI 1';
 const before=await readFile(binary);await writeFile(binary,'changed runtime');assert.equal((await requirements()).windows11.available,false);await writeFile(binary,before);
 assert.equal((await guestRequirements(binary,run,{platform:'darwin'})).windows11.available,false);
});
test('Windows 11 cannot lose its minimum resources or persistent TPM in a hardware edit',()=>{
 const valid={cpu:2,ram:4096,size:64,hardware:{tpm:'tpm-crb'}};assert.doesNotThrow(()=>validateWindows11(valid));
 for(const changes of [{cpu:1},{ram:2048},{size:32},{hardware:{tpm:'none'}},{cpu:undefined}])assert.throws(()=>validateWindows11({...valid,...changes}),/Windows 11 requires/);
 assert.doesNotThrow(()=>validateWindows11({...valid,hardware:{tpm:'tpm-crb',controller:'nvme'}},'nvme'));
 assert.throws(()=>validateWindows11({...valid,hardware:{tpm:'tpm-crb',controller:'sata'}},'nvme'),/acceptance covers the nvme/);
});
