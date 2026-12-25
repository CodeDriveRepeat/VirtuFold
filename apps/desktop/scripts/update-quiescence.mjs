// Application maintenance coordination. Guest data is never part of an update.
import {mkdir,lstat,readdir,readFile} from 'node:fs/promises';
import {connect} from 'node:net';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {homedir} from 'node:os';
import {acquireOwnedLock,releaseOwnedLock,recoverOwnedLock} from './owned-lock.mjs';
import {contact} from './session.mjs';
import {operationError} from './capabilities.mjs';
import {assertPackageMaintenanceIdle} from './package-maintenance.mjs';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const execute=promisify(execFile);
async function entries(directory){try{return await readdir(directory,{withFileTypes:true});}catch(error){if(error.code==='ENOENT')return [];throw error;}}
async function privateDirectory(directory){
 await mkdir(directory,{recursive:true,mode:0o700});const info=await lstat(directory);
 if(!info.isDirectory()||info.isSymbolicLink()||(process.getuid&&(info.uid!==process.getuid()||(info.mode&0o022))))throw Error('Application maintenance paths must be owned by this account and not writable by others.');
}
export async function applicationState(home=homedir()){
 const base=path.join(home,'.virtufold');await privateDirectory(base);
 const root=path.join(base,'application');await privateDirectory(root);
 return root;
}
export async function withUpdateMaintenance(home,operation){
 await assertPackageMaintenanceIdle();
 const root=await applicationState(home),lock=path.join(root,'maintenance.lock');
 const lease=await acquireOwnedLock(lock).catch(error=>{if(error.code==='EEXIST')throw operationError('conflict','Application maintenance is already running or its ownership is unresolved.');throw error;});
 try{return await operation();}finally{await releaseOwnedLock(lock,lease.token);}
}
export async function registerManager(home=homedir(),{health=false}={}){
 await assertPackageMaintenanceIdle();
 const register=async()=>{
  const root=await applicationState(home),directory=path.join(root,'managers');await privateDirectory(directory);
  if(!health){for(const entry of await entries(directory))if(/^health-[a-f0-9-]{36}\.lock$/.test(entry.name))await requireNoLock(path.join(directory,entry.name),'An update health process');}
  const lock=path.join(directory,(health?'health-':'')+randomUUID()+'.lock'),lease=await acquireOwnedLock(lock);
  return ()=>releaseOwnedLock(lock,lease.token);
 };
 // The updater holds maintenance while starting its IPC health child. Still
 // register that child, so it cannot become an invisible orphan if update dies.
 return health?register():withUpdateMaintenance(home,register);
}
async function livePort(port){
 return new Promise((resolve,reject)=>{
  const socket=connect(port,'127.0.0.1'),timer=setTimeout(()=>socket.destroy(Error('Could not establish whether a manager is stopped.')),1500);
  socket.once('connect',()=>{clearTimeout(timer);socket.destroy();resolve(true);});
  socket.once('error',error=>{clearTimeout(timer);socket.destroy();if(error.code==='ECONNREFUSED')resolve(false);else reject(error);});
 });
}
async function requireNoLock(lock,label){
 await recoverOwnedLock(lock);
 if(await lstat(lock).catch(error=>{if(error.code==='ENOENT')return null;throw error;}))throw operationError('conflict',label+' is active or has unresolved ownership. Stop it and resolve its state before updating.');
}
export async function assertUpdateQuiescent(home=homedir(),{backend=process.platform==='linux'?'libvirt':'direct',stopIdleNetworks=false,vir=async(...args)=>(await execute('/usr/bin/virsh',['--connect','qemu:///system',...args],{timeout:15000,maxBuffer:1024*1024})).stdout.trim(),registry=path.join(process.env.XDG_STATE_HOME||path.join(home,'.local','state'),'virtufold','machines')}={}){
 const root=await applicationState(home);
 for(const entry of await entries(path.join(root,'managers'))){
  if(!/^(?:health-)?[a-f0-9-]{36}\.lock$/.test(entry.name)||!entry.isDirectory())throw Error('Unknown manager ownership entry; preserve application state for recovery.');
  await requireNoLock(path.join(root,'managers',entry.name),'VirtuFold manager');
 }
 // Older managers do not register a lifetime lease. A private descriptor plus
 // any listener is sufficient to block maintenance; never send it a secret.
 for(const entry of await entries(path.join(home,'.virtufold','instances'))){
  if(!/^\d+\.json$/.test(entry.name)||!entry.isFile())throw Error('Unknown manager instance entry; preserve it for recovery.');
  const port=Number(entry.name.slice(0,-5));if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid manager port record.');
  if(await livePort(port))throw operationError('conflict','Quit every VirtuFold manager before updating.');
 }
 const vmHome=path.join(home,'VMs','VirtuFold');
 for(const entry of await entries(vmHome)){
  if(entry.name.startsWith('.restore-')||entry.name.startsWith('.creating-')||entry.name.startsWith('.restoring-')||entry.name.startsWith('.before-restore-'))throw operationError('conflict','An interrupted VM operation requires recovery before updating.');
  if(!uuid.test(entry.name))continue;
  if(!entry.isDirectory())throw Error('Unknown VM storage identity.');
  const profile=JSON.parse(await readFile(path.join(vmHome,entry.name,'machine.json'),'utf8'));
  if(profile.id!==entry.name)throw Error('Unknown VM identity; preserve its storage for recovery.');
  await requireNoLock(path.join(vmHome,entry.name,'running.lock'),'Virtual machine '+entry.name);
  await requireNoLock(path.join(vmHome,entry.name,'tpm-state','.active'),'Virtual TPM '+entry.name);
 }
 for(const name of ['.nics.lock','.networks.lock'])await requireNoLock(path.join(vmHome,name),'VM registry mutation');
 const networkDirectory=path.join(vmHome,'networks');
 for(const entry of await entries(networkDirectory)){
  if(!uuid.test(entry.name)||!entry.isDirectory())throw Error('Unknown shared-network ownership entry.');
  const dir=path.join(networkDirectory,entry.name),lock=path.join(dir,'running.lock');
  await recoverOwnedLock(lock);
  if(await lstat(lock).catch(error=>{if(error.code==='ENOENT')return null;throw error;})){
   if(!stopIdleNetworks)throw operationError('conflict','Stop idle shared-network workers before updating.');
   await contact(dir,entry.name,'shutdown');
   await requireNoLock(lock,'Shared network '+entry.name);
  }
 }
 if(backend==='libvirt'){
  const records=(await entries(registry)).filter(entry=>entry.name.endsWith('.json'));
  const owned=[];
  for(const entry of records){
   if(!entry.isFile()||!uuid.test(entry.name.slice(0,-5)))throw Error('Unknown libvirt ownership record.');
   const row=JSON.parse(await readFile(path.join(registry,entry.name),'utf8'));
   if(row.id!==entry.name.slice(0,-5)||row.phase&&row.phase!=='ready')throw operationError('conflict','Recover interrupted libvirt operations before updating.');
   owned.push(row.id);
  }
  await requireNoLock(path.join(registry,'.operations.lock'),'Libvirt resource mutation');
  if(owned.length){const running=(await vir('list','--uuid')).split('\n').filter(Boolean);if(owned.some(id=>running.includes(id)))throw operationError('conflict','Shut down managed libvirt guests before updating.');}
 }
 return {quiescent:true};
}
