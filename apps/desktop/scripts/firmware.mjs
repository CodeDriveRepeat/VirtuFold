import {access,copyFile,stat,readFile,lstat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {nativeTpmStatus} from './tpm.mjs';

export const windows11CoreFiles=['qemu-system-x86_64.exe','virtufold-tpm.dll','share/virtufold-secure-code.fd','share/virtufold-secure-vars.json','share/efi-e1000e.rom','share/vgabios-stdvga.bin','share/kvmvapic.bin'];
export async function guestRequirements(binary,run=promisify(execFile),{platform=process.platform}={}){
 let emulator=false;
 try{let result;try{result=await run(binary,['-tpmdev','help'],{windowsHide:true,timeout:10000,maxBuffer:16384});}catch(error){result=error;}emulator=/\b(?:emulator|virtufold)\b/.test((result.stdout??'')+' '+(result.stderr??''));}
 catch{}
 const secureBoot=await protectedFirmwareDependencies(path.dirname(binary),binary,run);
 let acceptanceReason='Combined installation, guest TPM readiness, login, guest reboot and cold disk boot have not been verified for these core binaries.';
 try{
  if(platform!=='win32')throw Error('This native Windows TPM runtime does not qualify Linux or macOS; those hosts require their own TPM backend and acceptance.');
  if(!secureBoot.available)throw Error(secureBoot.reason);
  const runtime=path.dirname(binary),manifest=JSON.parse(await readFile(path.join(runtime,'virtufold-runtime.json'),'utf8')),proof=manifest.windows11Acceptance;
  if(manifest.windows11InstallationVerified!==true||proof?.version!==1||!['secureBoot','tpm2Ready','guestDesktopLogin','guestReboot','installedOsBootWithoutIso'].every(key=>proof[key]===true)||!['sata','nvme'].includes(proof.controller)||!Array.isArray(proof.accelerators)||!proof.accelerators.length||proof.accelerators.some(id=>!['whpx','tcg'].includes(id))||!/^[a-f0-9]{64}$/.test(proof.evidenceSha256??''))throw Error(acceptanceReason);
  for(const file of windows11CoreFiles){
   const expected=proof.files?.[file];if(!/^[a-f0-9]{64}$/.test(expected??'')||expected!==manifest.files?.[file]?.sha256||createHash('sha256').update(await readFile(path.join(runtime,file))).digest('hex')!==expected)throw Error('The Windows 11 acceptance evidence does not match the selected runtime.');
  }
  const tpm=await nativeTpmStatus(runtime,binary,run,platform);if(!tpm.available)throw Error(tpm.reason);
  return {windows11:{available:true,tpmEmulator:true,secureBoot:true,firmwareCodeSha256:secureBoot.codeSha256,controller:proof.controller,accelerators:proof.accelerators,reason:'Native TPM 2.0 and enrolled Secure Boot match the recorded Windows installation/login and cold-boot check for '+proof.accelerators.join(', ')+' / '+proof.controller+'. Clean installer and host-platform qualification remain separate.'}};
 }catch(error){acceptanceReason=error.message;}
 return {windows11:{available:false,tpmEmulator:emulator,secureBoot:secureBoot.available,reason:(emulator?'QEMU reports a TPM backend; its matching runtime dependencies and per-VM state must also be checked.':'The installed QEMU did not report a usable TPM emulator backend.')+' '+secureBoot.reason+' Windows 11 remains unavailable until the combined persistent TPM 2.0 and enrolled Secure Boot firmware workflow is qualified. '+acceptanceReason}};
}

export function validateWindows11({cpu,ram,size,hardware},qualifiedController){
 if(![cpu,ram,size].every(Number.isInteger)||cpu<2||ram<4096||size<64)throw Error('Windows 11 requires at least 2 CPUs, 4096 MiB RAM and a 64 GiB system disk.');
 if(hardware&&hardware.tpm!=='tpm-crb')throw Error('Windows 11 requires its persistent TPM 2.0 CRB device; it cannot be disabled on this profile.');
 if(qualifiedController&&hardware?.controller!==qualifiedController)throw Error('Windows 11 installation acceptance covers the '+qualifiedController+' controller for this runtime. Preserve the installed disk and select that controller before starting.');
}

export async function protectedFirmwareDependencies(runtime,binary,run=promisify(execFile)){
 try{
  const manifest=JSON.parse(await readFile(path.join(runtime,'virtufold-runtime.json'),'utf8'));
  if(manifest.version!==1||manifest.secureBoot?.model!=='uefi-vars-x64'||manifest.secureBoot.code!=='share/virtufold-secure-code.fd'||manifest.secureBoot.template!=='share/virtufold-secure-vars.json')throw Error('Missing matching protected firmware manifest');
  if(!manifest.secureBoot.firmwareFixes?.includes('virt-mm-snp-probe-guard'))throw Error('This prototype firmware predates the required warm-reset fix. Build and select the current matching native runtime.');
  for(const relative of [manifest.secureBoot.code,manifest.secureBoot.template]){
   const file=path.join(runtime,relative),record=manifest.files?.[relative],info=await lstat(file);
   if(!info.isFile()||!record||info.size!==record.bytes||createHash('sha256').update(await readFile(file)).digest('hex')!==record.sha256)throw Error('Protected firmware integrity mismatch: '+relative);
  }
  const devices=(await run(binary,['-device','help'],{windowsHide:true,timeout:10000,maxBuffer:1024*1024})).stdout;
  if(!devices.includes('"uefi-vars-x64"'))throw Error('QEMU lacks the protected host variable service');
  return {available:true,code:path.join(runtime,manifest.secureBoot.code),codeSha256:manifest.files[manifest.secureBoot.code].sha256,vars:path.join(runtime,manifest.secureBoot.template),reason:'Matching enrolled Secure Boot firmware and protected host variable service found. Combined Windows installation acceptance is separate.'};
 }catch(error){return {available:false,reason:'Secure Boot requires the complete matching native runtime, enrolled firmware template and QEMU uefi-vars-x64 device. '+error.message};}
}
export async function provisionProtectedFirmware(dir,dependencies){
 if(!dependencies.available)throw Error(dependencies.reason);
 // Creation only. Never use a template to repair an existing variable store.
 await copyFile(dependencies.code,path.join(dir,'uefi-code.fd'),constants.COPYFILE_EXCL);
 await copyFile(dependencies.vars,path.join(dir,'uefi-vars.json'),constants.COPYFILE_EXCL);
}

export async function firmwareDependencies(runtime,env=process.env) {
 const system=process.platform==='linux'&&runtime==='/usr/bin';
 const code=env.VIRTUFOLD_UEFI_CODE || (system?'/usr/share/OVMF/OVMF_CODE_4M.fd':path.join(runtime,'share','edk2-x86_64-code.fd'));
 const vars=env.VIRTUFOLD_UEFI_VARS || (system?'/usr/share/OVMF/OVMF_VARS_4M.fd':path.join(runtime,'share','edk2-i386-vars.fd'));
 try {
  for(const file of [code,vars])if(!(await stat(file)).isFile())throw Error('Not a regular firmware file: '+file);
  return {available:true,code,vars,reason:'UEFI code and variable template found. Secure Boot and TPM are not enabled by this profile.'};
 }catch(error){return {available:false,code,vars,reason:'Install matching x86-64 EDK II/OVMF code and variable template files in QEMU share, or set VIRTUFOLD_UEFI_CODE and VIRTUFOLD_UEFI_VARS to their absolute paths. '+error.message};}
}
export async function provisionFirmware(dir,dependencies) {
 if(!dependencies.available)throw Error(dependencies.reason);
 await copyFile(dependencies.code,path.join(dir,'uefi-code.fd'));
 await copyFile(dependencies.vars,path.join(dir,'uefi-vars.fd'));
}
export async function firmwareArgs(dir,profile,{protectedFirmware=false,codeSha256,qualifiedCodeSha256}={}) {
 if(profile==='windows11'||protectedFirmware){
  if(qualifiedCodeSha256&&codeSha256!==qualifiedCodeSha256)throw Error('This VM retains different firmware code from the qualified Windows 11 runtime. Select its matching runtime or perform an explicit coordinated firmware migration; disks, variables and TPM state will not be replaced automatically.');
  for(const name of ['uefi-code.fd','uefi-vars.json']){const info=await lstat(path.join(dir,name)).catch(()=>null);if(!info?.isFile())throw Error('Missing persistent protected firmware '+name+'. Restore this VM’s firmware files from its backup; the variable store will not be regenerated.');}
  if(codeSha256&&createHash('sha256').update(await readFile(path.join(dir,'uefi-code.fd'))).digest('hex')!==codeSha256)throw Error('This VM’s protected firmware code changed. Restore its recorded firmware code from backup; private variables will not be replaced.');
  return ['-machine','q35','-bios','uefi-code.fd','-device','uefi-vars-x64,jsonfile=uefi-vars.json,force-secure-boot=on,use-pio=on'];
 }
 if(profile!=='windows10-uefi')return [];
 for(const name of ['uefi-code.fd','uefi-vars.fd'])await access(path.join(dir,name)).catch(()=>{throw Error('Missing persistent UEFI file '+name+'. Restore this VM’s firmware files from backup. Do not replace its variable store with an empty template.');});
 return ['-machine','q35','-drive','if=pflash,format=raw,unit=0,readonly=on,file=uefi-code.fd','-drive','if=pflash,format=raw,unit=1,file=uefi-vars.fd'];
}
export function validateRdpPort(port) {
 if(port!==null && (!Number.isInteger(port)||port<1024||port>65535))throw Error('Enhanced session port must be an integer from 1024 to 65535, or null to disable.');
 return port;
}
