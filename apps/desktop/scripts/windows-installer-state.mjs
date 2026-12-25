// Original retained-payload transactions. Unknown user files stay with the old
// application; no guessed-obsolete application contents are recursively deleted.
import {lstat,readdir,readFile,open,rename,statfs} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
const journalPath=app=>path.join(path.dirname(app),'.'+path.basename(app)+'.setup-journal.json');
const retained=(app,id,suffix)=>path.join(path.dirname(app),'.'+path.basename(app)+'.'+suffix+'-'+id);
async function info(file){try{return await lstat(file);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
async function identity(file){const s=await lstat(file,{bigint:true});if(!s.isDirectory()||s.isSymbolicLink()||s.ino===0n)throw Error('Reliable application directory identity is unavailable');return {device:String(s.dev),inode:String(s.ino),created:String(s.birthtimeNs)};}
const sameIdentity=(a,b)=>a&&b&&['device','inode','created'].every(key=>a[key]===b[key]);
async function atomic(file,value){const temporary=file+'.'+randomUUID()+'.tmp',handle=await open(temporary,'wx',0o600);try{await handle.writeFile(JSON.stringify(value,null,2)+'\n');await handle.sync();}finally{await handle.close();}await rename(temporary,file);}
export async function installerState(appRoot){
 const file=journalPath(appRoot),stat=await info(file);if(!stat)return null;
 if(!stat.isFile()||stat.isSymbolicLink()||stat.size>65536)throw Error('Unknown installer journal; preserve it for recovery');
 const state=JSON.parse(await readFile(file,'utf8'));
 if(state.version!==1||!uuid.test(state.id??'')||!same(state.appRoot,appRoot)||!['prepared','quarantined','committed','rolled-back'].includes(state.phase)||typeof state.hadPrevious!=='boolean')throw Error('Invalid installer journal; preserve it for recovery');return state;
}
export async function recoverInstallerState({appRoot,restoreRegistration=async()=>{}}){
 const state=await installerState(appRoot);if(!state||['committed','rolled-back'].includes(state.phase))return state;
 const previous=retained(appRoot,state.id,'previous'),prior=await info(previous),current=await info(appRoot);
 if(prior){
  if(!prior.isDirectory()||prior.isSymbolicLink())throw Error('Unknown retained application; no files removed');
  if(current){if(!current.isDirectory()||current.isSymbolicLink())throw Error('Unknown failed application');await rename(appRoot,retained(appRoot,state.id,'failed'));}
  await rename(previous,appRoot);
 }else if(!state.hadPrevious&&current){if(!current.isDirectory()||current.isSymbolicLink())throw Error('Unknown failed application');await rename(appRoot,retained(appRoot,state.id,'failed'));}
 else if(state.hadPrevious&&(!current||!sameIdentity(await identity(appRoot),state.previousIdentity)))throw Error('Retained previous application is missing; preserve installer state');
 await restoreRegistration(state.registration);const restored={...state,phase:'rolled-back'};await atomic(journalPath(appRoot),restored);return restored;
}
export async function prepareInstallerState({appRoot,registration=null,restoreRegistration=async()=>{},requiredBytes=0n,availableBytes=async directory=>{const s=await statfs(directory,{bigint:true});return s.bavail*s.bsize;},checkpoint=async()=>{}}){
 await recoverInstallerState({appRoot,restoreRegistration});
 const existing=await info(appRoot);if(existing&&(!existing.isDirectory()||existing.isSymbolicLink()))throw Error('Application directory must not be a link or file');
 if(registration&&!same(registration.installLocation,appRoot))throw Error('Existing registration belongs to another directory');
 if(existing&&(await readdir(appRoot)).length&&!registration)throw Error('Unregistered application directory contains files; move it aside explicitly');
 const free=await availableBytes(path.dirname(appRoot));if(typeof requiredBytes!=='bigint'||requiredBytes<0n||typeof free!=='bigint'||free<requiredBytes+64n*1024n*1024n)throw Error('Insufficient free space for the full new payload while retaining the previous application and 64 MiB reserve');
 let state={version:1,id:randomUUID(),appRoot:path.resolve(appRoot),phase:'prepared',hadPrevious:Boolean(existing),previousIdentity:existing?await identity(appRoot):null,registration};
 await atomic(journalPath(appRoot),state);await checkpoint('prepared');if(existing)await rename(appRoot,retained(appRoot,state.id,'previous'));await checkpoint('renamed');
 state={...state,phase:'quarantined'};await atomic(journalPath(appRoot),state);await checkpoint('quarantined');return state;
}
export async function commitInstallerState({appRoot,validate=async()=>{}}){const state=await installerState(appRoot);if(state?.phase!=='quarantined')throw Error('Installer transaction is not prepared');await validate(appRoot);const committed={...state,phase:'committed'};await atomic(journalPath(appRoot),committed);return committed;}
export async function assertInstallerLaunchAllowed(appRoot){const state=await installerState(appRoot);if(state&&!['committed','rolled-back'].includes(state.phase))throw Error('Windows Setup is in progress or was interrupted. Finish or rerun the installer to recover the retained previous application before launching VirtuFold.');}
