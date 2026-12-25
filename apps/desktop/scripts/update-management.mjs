// Original per-user update transactions. Never overwrite installed binaries,
// dpkg-managed files, VM disks, TPM state, networks or terminal workspaces.
import {mkdir,lstat,readdir,readFile,open,rename,unlink,copyFile,chmod,rm,statfs} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import path from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {manifestName,fileDigest,verifyUpdateBundle} from './update-manifest.mjs';
import {assertInstallerLaunchAllowed} from './windows-installer-state.mjs';
import {acquireOwnedLock,releaseOwnedLock} from './owned-lock.mjs';
import {assertUpdateQuiescent,withUpdateMaintenance} from './update-quiescence.mjs';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,digest=/^[a-f0-9]{64}$/;
const pointer=v=>v===null||v?.schemaVersion===1&&uuid.test(v.release??'')&&digest.test(v.manifestSha256??'')&&digest.test(v.baseManifestSha256??'');
async function readJson(file){try{const info=await lstat(file);if(!info.isFile()||info.isSymbolicLink()||info.size>16384)throw Error('Invalid update state file');return JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
async function syncDirectory(root){let h;try{h=await open(root,'r');await h.sync();}catch(e){if(process.platform!=='win32'||!['EPERM','EACCES','EISDIR','EINVAL'].includes(e.code))throw e;}finally{await h?.close();}}
async function atomic(file,value){const tmp=file+'.'+randomUUID()+'.tmp';let h;try{h=await open(tmp,'wx',0o600);await h.writeFile(JSON.stringify(value,null,2)+'\n');await h.sync();await h.close();h=null;await rename(tmp,file);await syncDirectory(path.dirname(file));}finally{await h?.close();await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}}
async function durableTree(root,files,manifestMode,base=root){
 for(const entry of await readdir(root,{withFileTypes:true})){
  const file=path.join(root,entry.name);if(entry.isDirectory()){await durableTree(file,files,manifestMode,base);continue;}
  if(!entry.isFile())throw Error('Unexpected staged update file');
  const relative=path.relative(base,file).replaceAll('\\','/'),mode=relative===manifestName?manifestMode:files[relative]?.mode;
  if(!Number.isInteger(mode))throw Error('Unrecorded staged update file');
  // Windows FlushFileBuffers needs a writable handle. Temporarily grant only
  // owner write inside the private staging tree, then restore read-only modes
  // while that same handle remains open and flush the metadata too.
  await chmod(file,mode|0o200);const handle=await open(file,'r+');
  try{await handle.sync();await chmod(file,mode);await handle.sync();}finally{await handle.close();}
 }
 await syncDirectory(root);
}
async function availableSpace(directory){const info=await statfs(directory,{bigint:true});return info.bavail*info.bsize;}
async function prepare(home){
 const parent=path.join(home,'.virtufold');await mkdir(parent,{recursive:true,mode:0o700});const root=path.join(parent,'application');await mkdir(root,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
 for(const folder of [parent,root]){const s=await lstat(folder);if(!s.isDirectory()||s.isSymbolicLink()||process.getuid&&(s.uid!==process.getuid()||s.mode&0o022))throw Error('Update state must be owned by your account and must not be a link');}
 await mkdir(path.join(root,'releases'),{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});const s=await lstat(path.join(root,'releases'));if(!s.isDirectory()||s.isSymbolicLink()||process.getuid&&(s.uid!==process.getuid()||s.mode&0o022))throw Error('Invalid or publicly writable release directory');return root;
}
async function locked(home,op){const root=await prepare(home),lease=await acquireOwnedLock(path.join(root,'.update.lock'));try{return await op(root);}finally{await releaseOwnedLock(path.join(root,'.update.lock'),lease.token);}}
async function readPointer(root,name='active.json'){const v=await readJson(path.join(root,name));if(!pointer(v))throw Error('Invalid update pointer; preserve update state for recovery');return v;}
async function writePointer(root,value,name='active.json'){if(!pointer(value))throw Error('Invalid update pointer');await atomic(path.join(root,name),value);}
function releasePath(root,v){if(!pointer(v)||!v)throw Error('Invalid release pointer');return path.join(root,'releases',v.release);}
async function recover(root){const j=await readJson(path.join(root,'journal.json'));if(!j)return;
 if(j.schemaVersion!==1||!uuid.test(j.id??'')||!['staging','prepared','activating','committed','rolled-back'].includes(j.phase)||!pointer(j.previous)||!pointer(j.next)||!pointer(j.rollbackBefore))throw Error('Invalid update journal; preserve it for recovery');
 if(!['committed','rolled-back'].includes(j.phase)){
  await writePointer(root,j.previous);await writePointer(root,j.rollbackBefore,'previous.json');
  if(j.phase==='staging'){
   const stage=path.join(root,'releases','.'+j.id+'.staging'),info=await lstat(stage).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
   if(info){if(!info.isDirectory()||info.isSymbolicLink())throw Error('Unexpected update staging state; preserve it for recovery');await rm(stage,{recursive:true});}
  }
  await atomic(path.join(root,'journal.json'),{...j,phase:'rolled-back',reason:'Interrupted update rolled back before launch'});
 }
}
async function identity(base){const file=path.join(base,manifestName),s=await lstat(file);if(!s.isFile()||s.isSymbolicLink())throw Error('Install a package containing application-update.json before using managed updates');return fileDigest(file);}
export async function checkApplicationHealth(root,{timeoutMs=90000,backend}={}){
 const child=spawn(path.join(root,process.platform==='win32'?'node.exe':'node'),[path.join(root,'scripts/serve.mjs'),'--no-open','--update-health',...(backend?['--backend='+backend]:[])],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe','ipc'],env:{...process.env,CI:'true',PYTHONDONTWRITEBYTECODE:'1'}});
 const exited=once(child,'close');let stderr='',timer;child.stderr.on('data',c=>{stderr=(stderr+c).slice(-4000);});child.stdout.resume();
 try{await Promise.race([new Promise((resolve,reject)=>{child.on('message',m=>{if(m?.type==='virtufold-update-ready')resolve();});child.once('error',reject);}),exited.then(([code])=>{throw Error('Candidate failed startup ('+code+'): '+stderr);}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Candidate health check timed out')),timeoutMs);})]);}
 finally{clearTimeout(timer);if(child.exitCode===null&&child.signalCode===null)child.kill();const kill=setTimeout(()=>child.kill('SIGKILL'),5000);kill.unref();try{await exited;}finally{clearTimeout(kill);}}
}
const quiet=home=>assertUpdateQuiescent(home,{stopIdleNetworks:true});
export async function updateStatus({base=process.env.VIRTUFOLD_INSTALLED_BASE||fileURLToPath(new URL('../',import.meta.url)),home=homedir()}={}){
 if(!path.isAbsolute(base))throw Error('Installed application base must be an absolute path');
 const root=path.join(home,'.virtufold','application');
 let baseManifestSha256,baseManifest;
 try{baseManifestSha256=await identity(base);baseManifest=JSON.parse(await readFile(path.join(base,manifestName),'utf8'));}
 catch(error){if(error.code==='ENOENT')return {supported:false,version:null,active:null,previous:null,pending:false,rollbackAvailable:false,requiresManagerQuit:true};throw error;}
 const active=await readPointer(root),previous=await readPointer(root,'previous.json'),journal=await readJson(path.join(root,'journal.json'));
 const overlayApplicable=Boolean(active&&active.baseManifestSha256===baseManifestSha256),pending=Boolean(journal&&!['committed','rolled-back'].includes(journal.phase));
 let version=baseManifest.version;if(overlayApplicable){const manifest=JSON.parse(await readFile(path.join(releasePath(root,active),manifestName),'utf8'));version=manifest.version;}
 return {supported:true,version,active,previous,pending,overlayApplicable,rollbackAvailable:Boolean(active&&overlayApplicable&&!pending),requiresManagerQuit:true};
}
export async function applicationStatus({base,home=homedir()}={}){return locked(home,async root=>{await recover(root);const active=await readPointer(root),previous=await readPointer(root,'previous.json'),baseManifestSha256=await identity(base);return {base,baseManifestSha256,active,previous,overlayApplicable:Boolean(active&&active.baseManifestSha256===baseManifestSha256),journal:await readJson(path.join(root,'journal.json'))};});}
export async function installedApplication({base,home=homedir()}={}){return locked(home,async root=>{
 let baseHash;
 try{baseHash=await identity(base);await verifyUpdateBundle(base,baseHash,{installed:true});}
 catch(cause){const error=Error('Installed application files are incomplete or changed. Repair or reinstall VirtuFold with the native installer. '+cause.message,{cause});error.code='ERR_VIRTUFOLD_INSTALLED_BASE';throw error;}
 await recover(root);const active=await readPointer(root);if(!active||active.baseManifestSha256!==baseHash)return base;const release=releasePath(root,active);await verifyUpdateBundle(release,active.manifestSha256);return release;
});}
export async function applyApplicationUpdate({base,candidate,expectedManifestSha256,home=homedir(),checkHealth=checkApplicationHealth,assertQuiescent=quiet,withMaintenance=withUpdateMaintenance,spaceAvailable=availableSpace,checkpoint=async()=>{}}={}){return locked(home,root=>withMaintenance(home,async()=>{
 if(process.platform==='win32')await assertInstallerLaunchAllowed(base);
 await assertQuiescent(home);await recover(root);const baseManifestSha256=await identity(base);await verifyUpdateBundle(base,baseManifestSha256,{installed:true});
 const manifest=await verifyUpdateBundle(candidate,expectedManifestSha256),manifestMode=(await lstat(path.join(candidate,manifestName))).mode&0o777;
 const free=await spaceAvailable(path.join(root,'releases')),required=Object.values(manifest.files).reduce((total,file)=>total+BigInt(file.bytes),BigInt((await lstat(path.join(candidate,manifestName))).size))+64n*1024n*1024n;
 if(typeof free!=='bigint'||free<required)throw Error('Insufficient free space for the complete application candidate and a 64 MiB reserve; no application was activated');
 const previous=await readPointer(root),id=randomUUID(),next={schemaVersion:1,release:id,manifestSha256:expectedManifestSha256,baseManifestSha256};
 let j={schemaVersion:1,id,phase:'staging',previous,next,rollbackBefore:await readPointer(root,'previous.json'),version:manifest.version};await atomic(path.join(root,'journal.json'),j);await checkpoint('staging');
 const stage=path.join(root,'releases','.'+id+'.staging'),release=releasePath(root,next);await mkdir(stage,{mode:0o700});
 for(const name of Object.keys(manifest.files)){const target=path.join(stage,name);await mkdir(path.dirname(target),{recursive:true,mode:0o700});await copyFile(path.join(candidate,name),target);}
 await copyFile(path.join(candidate,manifestName),path.join(stage,manifestName));await durableTree(stage,manifest.files,manifestMode);await verifyUpdateBundle(stage,expectedManifestSha256);await rename(stage,release);await syncDirectory(path.dirname(release));
 j={...j,phase:'prepared'};await atomic(path.join(root,'journal.json'),j);await checkpoint('prepared');j={...j,phase:'activating'};await atomic(path.join(root,'journal.json'),j);await writePointer(root,next);await checkpoint('activating');
 try{await checkHealth(release);await assertQuiescent(home);}catch(e){await writePointer(root,previous);await atomic(path.join(root,'journal.json'),{...j,phase:'rolled-back',reason:'Candidate health check failed: '+e.message});throw Error('Update health check failed; previous application restored. '+e.message);}
 await writePointer(root,previous,'previous.json');await checkpoint('previous-saved');await atomic(path.join(root,'journal.json'),{...j,phase:'committed'});await checkpoint('committed');return {version:manifest.version,release,manifestSha256:expectedManifestSha256};
}));}
export async function rollbackApplication({base,home=homedir(),checkHealth=checkApplicationHealth,assertQuiescent=quiet,withMaintenance=withUpdateMaintenance}={}){return locked(home,root=>withMaintenance(home,async()=>{
 if(process.platform==='win32')await assertInstallerLaunchAllowed(base);
 await assertQuiescent(home);await recover(root);const previous=await readPointer(root,'previous.json'),current=await readPointer(root),baseHash=await identity(base);if(!current)throw Error('No active managed application update to roll back');
 if(current.baseManifestSha256!==baseHash||previous&&previous.baseManifestSha256!==baseHash)throw Error('The OS package changed; old overlays are not applied to the new package');const target=previous?releasePath(root,previous):base;await verifyUpdateBundle(target,previous?.manifestSha256??baseHash,{installed:!previous});await checkHealth(target);await assertQuiescent(home);
 const j={schemaVersion:1,id:randomUUID(),phase:'activating',previous:current,next:previous,rollbackBefore:previous};await atomic(path.join(root,'journal.json'),j);await writePointer(root,previous);await writePointer(root,current,'previous.json');await atomic(path.join(root,'journal.json'),{...j,phase:'committed'});return {restored:target};
}));}
