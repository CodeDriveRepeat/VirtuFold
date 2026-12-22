import {swtpmStatus,provisionSwtpm,checkSwtpmState,removeSwtpm,socketPlaceholder} from './swtpm.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {lstat,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import path from 'node:path';

const runDefault=promisify(execFile);
const options={windowsHide:true,timeout:10000,maxBuffer:16384};
const recordFile='tpm.json';
const validId=id=>typeof id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);
const guidance='Install the matching VirtuFold native Windows QEMU runtime, virtufold-tpm.dll and virtufold-tpm-tool.exe together. Stock Windows QEMU does not provide this backend.';
async function exists(file){try{return await lstat(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}}
export async function nativeTpmStatus(runtime,binary,run=runDefault,platform=process.platform){
 const library=path.join(runtime,'virtufold-tpm.dll'),tool=path.join(runtime,'virtufold-tpm-tool.exe');
 if(['linux','darwin'].includes(platform))return swtpmStatus(runtime,binary,run,platform);
 if(platform!=='win32')return {available:false,reason:'Unsupported TPM host platform.'};
 try{
  for(const file of [library,tool])if(!(await lstat(file)).isFile())throw Error('Missing native TPM component');
  let help;try{help=await run(binary,['-tpmdev','help'],options);}catch(error){help=error;}
  if(!/\bvirtufold\b/.test((help.stdout??'')+' '+(help.stderr??'')))throw Error('QEMU lacks the virtufold TPM backend');
  const version=await run(tool,['--version'],options);
  if(version.stdout.trim()!=='VirtuFold native TPM 2.0 ABI 1')throw Error('Native TPM library ABI mismatch');
  return {available:true,library,tool,reason:'Native TPM 2.0 available. Each VM has independent persistent state; firmware Secure Boot is configured separately.'};
 }catch(error){return {available:false,reason:guidance+' '+error.message};}
}
async function record(dir){
 try{return JSON.parse(await readFile(path.join(dir,recordFile),'utf8'));}
 catch(error){if(error.code==='ENOENT')return null;throw Error('Cannot read TPM ownership record. Restore this VM’s TPM files from backup.');}
}
export async function checkTpmState(dir,id){
 const metadata=await record(dir);
 if(metadata?.backend==='swtpm')return checkSwtpmState(dir,id);
 if(!validId(id)||!metadata||metadata.version!==1||metadata.owner!==id||metadata.ready!==true)throw Error('TPM state is missing, incomplete or belongs to another VM. Restore NVChip and tpm.json from this VM’s backup; state will not be regenerated.');
 const state=await exists(path.join(dir,'NVChip'));
 if(!state?.isFile()||state.isSymbolicLink()||state.size!==16384)throw Error('Missing or invalid TPM NVChip. Restore this VM’s TPM state from backup; it will not be regenerated.');
}
export async function provisionTpm(dir,id,status,run=runDefault){
 if(!validId(id))throw Error('Invalid VM identity for TPM provisioning');
 if(!status.available)throw Error(status.reason);
 if(status.backend==='swtpm')return provisionSwtpm(dir,id,status,run);
 if(await record(dir)){await checkTpmState(dir,id);return;}
 if(await exists(path.join(dir,'NVChip')))throw Error('Unowned TPM NVChip already exists. Recover its ownership record before enabling TPM; the file will not be overwritten.');
 // Reserve ownership before manufacturing. An interrupted provision remains
 // explicit incomplete state; retry must never silently manufacture new keys.
 await writeFile(path.join(dir,recordFile),JSON.stringify({version:1,owner:id,ready:false}),{flag:'wx',mode:0o600});
 await run(status.tool,['--create'],{...options,cwd:dir,timeout:60000});
 const state=await exists(path.join(dir,'NVChip'));
 if(!state?.isFile()||state.size!==16384)throw Error('TPM provisioning did not create valid state. Preserve the VM folder for recovery.');
 await writeFile(path.join(dir,'tpm.tmp'),JSON.stringify({version:1,owner:id,ready:true}),{flag:'wx',mode:0o600});
 await rename(path.join(dir,'tpm.tmp'),path.join(dir,recordFile));
}
export async function tpmArgs(dir,id,hardware,runtime,binary){
 if((hardware.tpm??'none')==='none')return [];
 const status=await nativeTpmStatus(runtime,binary);
 if(!status.available)throw Error(status.reason);
 await checkTpmState(dir,id);
 const stored=await record(dir);
 if(status.backend==='swtpm'){if(stored.backend!=='swtpm')throw Error('This TPM state belongs to a different backend; restore its original runtime.');return ['-chardev','socket,id=vtpm,path='+socketPlaceholder,'-tpmdev','emulator,id=vtpm,chardev=vtpm','-device','tpm-crb,tpmdev=vtpm'];}
 if(stored.backend==='swtpm')throw Error('This TPM state requires its original swtpm backend.');
 return ['-tpmdev','virtufold,id=vtpm,library='+status.library.replaceAll('\\','/').replaceAll(',',',,'),'-device','tpm-crb,tpmdev=vtpm'];
}
export async function removeTpm(dir,id){
 const metadata=await record(dir);
 if(!metadata)return;
 if(metadata.backend==='swtpm')return removeSwtpm(dir,id);
 if(!validId(id)||metadata.version!==1||metadata.owner!==id)throw Error('TPM ownership mismatch; deletion blocked.');
 for(const file of ['NVChip','tpm.tmp',recordFile])await unlink(path.join(dir,file)).catch(error=>{if(error.code!=='ENOENT')throw error;});
}
