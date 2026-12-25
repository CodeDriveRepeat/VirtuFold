// Standard libtpms/swtpm integration. State is manufactured only at explicit creation.
import {stat,lstat,mkdir,mkdtemp,readFile,writeFile,rename,readdir,unlink,rmdir} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {acquireOwnedLock,releaseOwnedLock,recoverOwnedLock} from './owned-lock.mjs';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
const validId=id=>typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
export const socketPlaceholder='__VIRTUFOLD_TPM_SOCKET__';
export async function swtpmStatus(runtime,binary,run=promisify(execFile),platform=process.platform){
 try{
  let help;try{help=await run(binary,['-tpmdev','help'],{timeout:10000,maxBuffer:16384});}catch(error){help=error;}
  if(!/\bemulator\b/.test((help.stdout??'')+' '+(help.stderr??'')))throw Error('QEMU lacks its emulator TPM backend.');
  for(const base of [runtime,...(platform==='linux'?['/usr/bin']:['/opt/homebrew/bin','/usr/local/bin'])]){
   const emulator=path.join(base,'swtpm'),tool=path.join(base,'swtpm_setup');
   if(!(await stat(emulator).catch(()=>null))?.isFile()||!(await stat(tool).catch(()=>null))?.isFile())continue;
   const result=await run(emulator,['--version'],{timeout:10000,maxBuffer:16384});
   if(!/TPM emulator|swtpm/i.test(result.stdout))continue;
   return {available:true,backend:'swtpm',emulator,tool,reason:'Persistent software TPM 2.0 via swtpm; firmware Secure Boot is separate.'};
  }
  throw Error('Matching swtpm and swtpm_setup executables were not found.');
 }catch(error){return {available:false,backend:'swtpm',reason:(platform==='darwin'?'Install swtpm with Homebrew or the complete bundled runtime.':'Install swtpm and swtpm-tools from your distribution.')+' '+error.message};}
}
async function metadata(dir,id){
 const value=JSON.parse(await readFile(path.join(dir,'tpm.json'),'utf8'));
 if(!validId(id)||value.version!==1||value.owner!==id||value.backend!=='swtpm'||value.ready!==true)throw Error('TPM ownership or provisioning is incomplete; restore this VM’s original state. It will not be regenerated.');
 return value;
}
export async function checkSwtpmState(dir,id){
 await metadata(dir,id);const directory=await lstat(path.join(dir,'tpm-state')).catch(()=>null);
 const state=await lstat(path.join(dir,'tpm-state','tpm2-00.permall')).catch(()=>null);
 if(!directory?.isDirectory()||directory.isSymbolicLink()||!state?.isFile()||state.isSymbolicLink()||!state.size)throw Error('Missing or invalid persistent swtpm state; restore its original files. State will not be regenerated.');
}
export async function provisionSwtpm(dir,id,status,run=promisify(execFile)){
 if(!validId(id)||!status.available)throw Error(status.reason||'Invalid TPM identity');
 const record=path.join(dir,'tpm.json');
 if(await lstat(record).catch(()=>null)){await checkSwtpmState(dir,id);return;}
 if(await lstat(path.join(dir,'tpm-state')).catch(()=>null)||await lstat(path.join(dir,'NVChip')).catch(()=>null))throw Error('Unowned TPM state exists; refusing to overwrite it.');
 await writeFile(record,JSON.stringify({version:1,owner:id,backend:'swtpm',ready:false}),{flag:'wx',mode:0o600});
 const state=path.join(dir,'tpm-state');await mkdir(state,{mode:0o700});
 await run(status.tool,['--tpm2','--tpmstate',state,'--createek','--lock-nvram','--not-overwrite','--config','/dev/null'],{timeout:60000,maxBuffer:16384,env:{...process.env,PATH:path.dirname(status.emulator)+path.delimiter+(process.env.PATH??'')}});
 const info=await lstat(path.join(state,'tpm2-00.permall')).catch(()=>null);
 if(!info?.isFile()||info.isSymbolicLink()||!info.size)throw Error('TPM provisioning did not create state; retain the VM for recovery.');
 await writeFile(path.join(dir,'tpm.tmp'),JSON.stringify({version:1,owner:id,backend:'swtpm',ready:true}),{flag:'wx',mode:0o600});await rename(path.join(dir,'tpm.tmp'),record);
}
export async function startSwtpm(dir,id,runtime,binary){
 await checkSwtpmState(dir,id);const status=await swtpmStatus(runtime,binary);if(!status.available)throw Error(status.reason);
 const lock=path.join(dir,'tpm-state','.active');const lease=await acquireOwnedLock(lock,'worker');
 let temporary,child,closed;let errorText='';let released=false;
 const close=async()=>{if(released)return;released=true;if(child&&child.exitCode===null&&child.signalCode===null){child.kill();const timer=setTimeout(()=>child.kill('SIGKILL'),5000);try{await closed;}finally{clearTimeout(timer);}}
  if(temporary){await unlink(path.join(temporary,'control.sock')).catch(e=>{if(e.code!=='ENOENT')throw e;});await rmdir(temporary);}await releaseOwnedLock(lock,lease.token);};
 try{
  // Private short socket path also works within macOS's Unix socket length limit.
  temporary=await mkdtemp('/tmp/vf-tpm-');const socket=path.join(temporary,'control.sock');
  child=spawn(status.emulator,['socket','--tpm2','--tpmstate','dir='+path.join(dir,'tpm-state'),'--ctrl','type=unixio,path='+socket+',mode=0600','--terminate'],{stdio:['ignore','ignore','pipe']});
  closed=once(child,'close');closed.catch(()=>{});child.stderr.on('data',bytes=>{errorText=(errorText+bytes).slice(-2048);});
  let startupError;child.on('error',error=>{startupError=error;});
  for(let i=0;i<100;i++){if(startupError||child.exitCode!==null||child.signalCode!==null)throw Error('swtpm startup failed. '+(startupError?.message||errorText));if((await lstat(socket).catch(()=>null))?.isSocket())return {socket,close};await delay(50);}
  throw Error('swtpm startup timed out.');
 }catch(error){await close();throw error;}
}
export async function removeSwtpm(dir,id){
 const record=JSON.parse(await readFile(path.join(dir,'tpm.json'),'utf8'));
 if(!validId(id)||record.owner!==id||record.version!==1||record.backend!=='swtpm')throw Error('TPM ownership mismatch; deletion blocked.');
 const state=path.join(dir,'tpm-state');await recoverOwnedLock(path.join(state,'.active'));const directory=await lstat(state).catch(()=>null);
 if(directory){
  if(!directory.isDirectory()||directory.isSymbolicLink())throw Error('TPM directory identity changed.');
  const names=await readdir(state);
  for(const name of names){const info=await lstat(path.join(state,name));if(!/^(tpm2-00\.(permall|volatilestate|savestate)|\.lock)$/.test(name)||!info.isFile()||info.isSymbolicLink())throw Error('Unexpected or active TPM state; retain it for recovery.');}
  for(const name of names)await unlink(path.join(state,name));await rmdir(state);
 }
 for(const name of ['tpm.tmp','tpm.json'])await unlink(path.join(dir,name)).catch(error=>{if(error.code!=='ENOENT')throw error;});
}
