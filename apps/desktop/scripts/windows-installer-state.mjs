// Original retained-payload transactions. Unknown user files stay with the old
// application; no guessed-obsolete application contents are recursively deleted.
import {lstat,readdir,readFile,open,rename,statfs} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import path from 'node:path';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
const journalPath=app=>path.join(path.dirname(app),'.'+path.basename(app)+'.setup-journal.json');
const retained=(app,id,suffix)=>path.join(path.dirname(app),'.'+path.basename(app)+'.'+suffix+'-'+id);
async function info(file){try{return await lstat(file);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
async function identity(file){const s=await lstat(file,{bigint:true});if(!s.isDirectory()||s.isSymbolicLink()||s.ino===0n)throw Error('Reliable application directory identity is unavailable');return {device:String(s.dev),inode:String(s.ino),created:String(s.birthtimeNs)};}
const sameIdentity=(a,b)=>a&&b&&['device','inode','created'].every(key=>a[key]===b[key]);
const validSetupOwner=value=>value&&Number.isSafeInteger(value.pid)&&value.pid>0&&typeof value.start==='string'&&/^\d{1,32}$/.test(value.start)&&typeof value.host==='string'&&value.host.startsWith('win32:')&&uuid.test(value.host.slice(6))&&typeof value.boot==='string'&&value.boot.startsWith('win32:')&&uuid.test(value.boot.slice(6));
// A dead neutral helper does not prove Setup stopped copying files. Persist and
// check the original Setup identity before another transaction restores a tree.
export async function requireInstallerRecoveryOwner(state,{transaction,processStart}){
 const previous=state.setupOwner;
 if(!validSetupOwner(previous)||!validSetupOwner(transaction))throw Error('Original Windows Setup ownership is unresolved; preserve the installer journal');
 if(previous.host!==transaction.host)throw Error('The installer journal belongs to another host; automatic recovery refused');
 if(previous.boot!==transaction.boot)return;
 if(previous.pid===transaction.pid&&previous.start===transaction.start)return;
 const start=await processStart(previous.pid);
 if(start===null||typeof start==='string'&&/^\d{1,32}$/.test(start)&&start!==previous.start)return;
 throw Error('The original Windows Setup is still active or cannot be identified; recovery refused');
}
async function fingerprint(root){const digest=createHash('sha256');async function walk(directory,relative=''){for(const name of (await readdir(directory)).sort()){const file=path.join(directory,name),key=relative?relative+'/'+name:name,stat=await lstat(file);if(stat.isSymbolicLink()||!stat.isFile()&&!stat.isDirectory())throw Error('Unknown retained payload filesystem entry');if(stat.isDirectory()){digest.update(JSON.stringify([key,'directory']));await walk(file,key);}else{const hash=createHash('sha256');for await(const bytes of createReadStream(file))hash.update(bytes);digest.update(JSON.stringify([key,stat.size,hash.digest('hex')]));}}}await walk(root);return digest.digest('hex');}
async function atomic(file,value){const temporary=file+'.'+randomUUID()+'.tmp',handle=await open(temporary,'wx',0o600);try{await handle.writeFile(JSON.stringify(value,null,2)+'\n');await handle.sync();}finally{await handle.close();}await rename(temporary,file);}
export async function installerState(appRoot){
 const file=journalPath(appRoot),stat=await info(file);if(!stat)return null;
 if(!stat.isFile()||stat.isSymbolicLink()||stat.size>65536)throw Error('Unknown installer journal; preserve it for recovery');
 const state=JSON.parse(await readFile(file,'utf8'));
 if(state.version!==1||!uuid.test(state.id??'')||!same(state.appRoot,appRoot)||!['prepared','quarantined','committed','rolled-back'].includes(state.phase)||typeof state.hadPrevious!=='boolean')throw Error('Invalid installer journal; preserve it for recovery');return state;
}
export async function recoverInstallerState({appRoot,restoreRegistration=async()=>{},checkpoint=async()=>{},assertRecoveryAllowed=async()=>{}}){
 const state=await installerState(appRoot);if(!state)return state;
 if(state.uninstallOwner){
  if(!['committed','rolled-back'].includes(state.phase))throw Error('Overlapping installation and removal journal; preserve it for recovery');
  await assertRecoveryAllowed({...state,setupOwner:state.uninstallOwner});
  // Removal may already have finished. Never resurrect the previous payload
  // when repairing an abandoned uninstall; retain what remains for new Setup.
  const recovered={...state,uninstallOwner:null};await atomic(journalPath(appRoot),recovered);return recovered;
 }
 if(['committed','rolled-back'].includes(state.phase))return state;
 await assertRecoveryAllowed(state);
 const previous=retained(appRoot,state.id,'previous'),prior=await info(previous),current=await info(appRoot);
 if(prior){
  if(!prior.isDirectory()||prior.isSymbolicLink())throw Error('Unknown retained application; no files removed');
  if(await fingerprint(previous)!==state.previousDigest)throw Error('Retained application contents changed; preserve them for recovery');
  if(current){if(!current.isDirectory()||current.isSymbolicLink())throw Error('Unknown failed application');await rename(appRoot,retained(appRoot,state.id,'failed'));}
  await rename(previous,appRoot);
 }else if(!state.hadPrevious&&current){if(!current.isDirectory()||current.isSymbolicLink())throw Error('Unknown failed application');await rename(appRoot,retained(appRoot,state.id,'failed'));}
 else if(state.hadPrevious&&(!current||!sameIdentity(await identity(appRoot),state.previousIdentity)))throw Error('Retained previous application is missing; preserve installer state');
 await checkpoint('payload-restored');await restoreRegistration(state.registration);const restored={...state,phase:'rolled-back'};await atomic(journalPath(appRoot),restored);return restored;
}
export async function prepareInstallerState({appRoot,registration=null,setupOwner=null,restoreRegistration=async()=>{},assertRecoveryAllowed=async()=>{},requiredBytes=0n,availableBytes=async directory=>{const s=await statfs(directory,{bigint:true});return s.bavail*s.bsize;},checkpoint=async()=>{}}){
 await recoverInstallerState({appRoot,restoreRegistration,assertRecoveryAllowed});
 const priorState=await installerState(appRoot);if(priorState?.phase==='committed')await assertRecoveryAllowed(priorState);
 const existing=await info(appRoot);if(existing&&(!existing.isDirectory()||existing.isSymbolicLink()))throw Error('Application directory must not be a link or file');
 if(registration&&!same(registration.installLocation,appRoot))throw Error('Existing registration belongs to another directory');
 if(existing&&(await readdir(appRoot)).length&&!registration)throw Error('Unregistered application directory contains files; move it aside explicitly');
 const free=await availableBytes(path.dirname(appRoot));if(typeof requiredBytes!=='bigint'||requiredBytes<0n||typeof free!=='bigint'||free<requiredBytes+64n*1024n*1024n)throw Error('Insufficient free space for the full new payload while retaining the previous application and 64 MiB reserve');
 const oldNode=existing?await info(path.join(appRoot,'node.exe')):null;
 let state={version:1,id:randomUUID(),appRoot:path.resolve(appRoot),phase:'prepared',setupOwner,hadPrevious:Boolean(existing),rollbackAvailable:Boolean(registration&&oldNode?.isFile()&&!oldNode.isSymbolicLink()),previousIdentity:existing?await identity(appRoot):null,previousDigest:existing?await fingerprint(appRoot):null,registration};
 await atomic(journalPath(appRoot),state);await checkpoint('prepared');if(existing)await rename(appRoot,retained(appRoot,state.id,'previous'));await checkpoint('renamed');
 state={...state,phase:'quarantined'};await atomic(journalPath(appRoot),state);await checkpoint('quarantined');return state;
}
export async function commitInstallerState({appRoot,validate=async()=>{}}){const state=await installerState(appRoot);if(state?.phase!=='quarantined')throw Error('Installer transaction is not prepared');await validate(appRoot);const committed={...state,phase:'committed'};await atomic(journalPath(appRoot),committed);return committed;}
export async function assertInstallerLaunchAllowed(appRoot){const state=await installerState(appRoot);if(state?.uninstallOwner)throw Error('Windows application removal is in progress or was interrupted. Finish removal or rerun Setup before launching VirtuFold.');if(state&&!['committed','rolled-back'].includes(state.phase))throw Error('Windows Setup is in progress or was interrupted. Finish or rerun the installer to recover the retained previous application before launching VirtuFold.');}
export async function beginInstallerRemoval({appRoot,setupOwner,assertRecoveryAllowed=async()=>{}}){
 const state=await installerState(appRoot);if(!state||!['committed','rolled-back'].includes(state.phase)||state.uninstallOwner)throw Error('Recover the native installer journal before removing the application');
 if(!validSetupOwner(setupOwner))throw Error('Uninstaller ownership is unresolved');
 await assertRecoveryAllowed(state);
 await atomic(journalPath(appRoot),{...state,uninstallOwner:setupOwner});
}
export async function rollbackCommittedInstallerState({appRoot,restoreRegistration=async()=>{},assertRecoveryAllowed=async()=>{}}){
 const state=await installerState(appRoot);if(state?.phase!=='committed'||!state.rollbackAvailable)throw Error('No committed prior Windows application payload is available');
 if(state.uninstallOwner)throw Error('Finish or recover application removal before package rollback');
 await assertRecoveryAllowed(state);
 const prior=retained(appRoot,state.id,'previous');if(!sameIdentity(await identity(prior),state.previousIdentity))throw Error('The retained application identity changed; rollback refused');
 if(await fingerprint(prior)!==state.previousDigest)throw Error('The retained application contents changed; rollback refused');
 await atomic(journalPath(appRoot),{...state,phase:'quarantined'});return recoverInstallerState({appRoot,restoreRegistration,assertRecoveryAllowed});
}
