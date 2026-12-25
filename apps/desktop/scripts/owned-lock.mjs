// Restart-safe ownership for persistent resource locks. Unknown/legacy owners
// remain blocked; inability to contact a supervisor is never proof of death.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash,randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {readFile,writeFile,mkdir,lstat,readdir,realpath,rename,rm} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
const run=promisify(execFile),uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
let bootPromise,hostPromise,selfStartPromise;
const validBoot=value=>typeof value==='string'&&/^(?:linux|win32):/.test(value)&&uuid.test(value.slice(6));
const validHost=value=>typeof value==='string'&&(/^linux:[a-f0-9]{32}$/.test(value)||value.startsWith('win32:')&&uuid.test(value.slice(6)));
export function linuxProcessStart(stat){
 const fields=stat.slice(stat.lastIndexOf(')')+2).trim().split(/\s+/);
 if(!/^\d+$/.test(fields[19]??''))throw Error('Cannot identify process start');
 return fields[19];
}
async function powershell(script){
 const executable=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
 return (await run(executable,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from("$ErrorActionPreference='Stop'; "+script,'utf16le').toString('base64')],{windowsHide:true,timeout:10000,maxBuffer:16384})).stdout.trim();
}
export async function hostBootIdentity(){
 if(!bootPromise)bootPromise=(async()=>{
  if(process.platform==='linux'){const id=String(await readFile('/proc/sys/kernel/random/boot_id','utf8')).trim();return uuid.test(id)?'linux:'+id:null;}
  if(process.platform==='win32'){
   // Use the kernel's boot GUID, never a wall-clock-derived boot timestamp.
   const id=(await powershell(`Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class VirtuFoldBootIdentity {
 [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int kind, IntPtr data, uint size, out uint returned);
 public static string Read() {
  IntPtr data=Marshal.AllocHGlobal(32);
  try {
   uint returned;
   int status=NtQuerySystemInformation(90,data,32,out returned);
   if(status!=0 || returned<16) throw new InvalidOperationException("Cannot identify kernel boot: "+status);
   return ((Guid)Marshal.PtrToStructure(data,typeof(Guid))).ToString();
  } finally { Marshal.FreeHGlobal(data); }
 }
}
'@
[VirtuFoldBootIdentity]::Read()`)).toLowerCase();
   return uuid.test(id)?'win32:'+id:null;
  }
  return null;
 })().catch(()=>null);
 return bootPromise;
}
export async function machineIdentity(){
 if(!hostPromise)hostPromise=(async()=>{
  if(process.platform==='linux'){
   const id=String(await readFile('/etc/machine-id','utf8')).trim();
   return /^[a-f0-9]{32}$/.test(id)&&!/^0+$/.test(id)?'linux:'+id:null;
  }
  if(process.platform==='win32'){
   const id=(await powershell("(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Cryptography' -Name MachineGuid).MachineGuid")).toLowerCase();
   return uuid.test(id)?'win32:'+id:null;
  }
  return null;
 })().catch(()=>null);
 return hostPromise;
}
export async function processStartIdentity(pid){
 if(!Number.isSafeInteger(pid)||pid<1)throw Error('Invalid process identity');
 if(process.platform==='linux'){
  try{return linuxProcessStart(await readFile('/proc/'+pid+'/stat','utf8'));}catch(error){if(error.code==='ENOENT')return null;throw error;}
 }
 if(process.platform==='win32'){
  const start=await powershell("$p=Get-CimInstance Win32_Process -Filter 'ProcessId = "+pid+"'; if($p){$p.CreationDate.ToUniversalTime().Ticks.ToString()}");
  if(!start)return null;if(!/^\d{1,32}$/.test(start))throw Error('Cannot identify process start');return start;
 }
 // No automatic recovery without a reliable boot and process birth identity.
 return null;
}
async function owner(kind){
 selfStartPromise??=processStartIdentity(process.pid).catch(()=>null);
 const [host,boot,start]=await Promise.all([machineIdentity(),hostBootIdentity(),selfStartPromise]);
 return {version:1,token:randomUUID(),kind,host,boot,pid:process.pid,start};
}
function valid(value){return value?.version===1&&uuid.test(value.token??'')&&['mutation','worker'].includes(value.kind)&&Number.isSafeInteger(value.pid)&&value.pid>0&&(value.host===null||validHost(value.host))&&(value.boot===null||validBoot(value.boot))&&(!value.host||!value.boot||value.host.split(':')[0]===value.boot.split(':')[0])&&(value.start===null||typeof value.start==='string'&&/^\d{1,32}$/.test(value.start));}
export async function staleOwner(record,{boot=hostBootIdentity,host=machineIdentity,processStart=processStartIdentity}={}){
 if(!valid(record))return false;
 const currentHost=await host();
 if(!currentHost||!record.host||currentHost!==record.host)return false; // Never reclaim a different host's shared files.
 const current=await boot();
 if(!validBoot(current)||!record.boot)return false;
 if(current!==record.boot)return true; // No old-boot child can still own guest data.
 if(record.kind!=='mutation'||!record.start)return false; // An orphaned guest may survive its supervisor.
 try{const start=await processStart(record.pid);return start===null||start!==record.start;}catch{return false;}
}
async function readOwner(lock){
 const info=await lstat(lock);if(!info.isDirectory()||info.isSymbolicLink())throw Error('Resource lock is not a directory');
 const file=path.join(lock,'owner.json'),entry=await lstat(file);
 if(!entry.isFile()||entry.isSymbolicLink()||entry.size>4096)throw Error('Invalid resource lock owner');
 const record=JSON.parse(await readFile(file,'utf8'));if(!valid(record))throw Error('Invalid resource lock owner');return record;
}
// An OS-owned gate serializes reclamation with fresh acquisitions. Abstract Unix
// sockets / Windows named pipes vanish on process exit, unlike a directory gate.
async function gated(lock,operation){
 if(!['linux','win32'].includes(process.platform))return operation();
 const parent=await realpath(path.dirname(lock));
 const key=createHash('sha256').update(path.join(parent,path.basename(lock))).digest('hex');
 const address=process.platform==='linux'?'\0virtufold-lock-'+key:'\\\\.\\pipe\\virtufold-lock-'+key;
 let server;
 for(let attempt=0;attempt<500;attempt++){
  server=createServer(socket=>socket.destroy());
  try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(address,resolve);});break;}
  catch(error){server.close();if(error.code!=='EADDRINUSE'||attempt===499)throw error;await delay(20);}
 }
 try{return await operation();}finally{await new Promise(resolve=>server.close(resolve));}
}
async function retire(lock,record){
 // Only lock metadata may be retired. Never remove unexpected state or links.
 for(const entry of await readdir(lock,{withFileTypes:true})){
  if(!entry.isFile()||!['owner.json','session.json'].includes(entry.name)&&!/^owner\.[a-f0-9-]{36}\.tmp$/.test(entry.name))throw Error('Unexpected resource lock contents; preserve for recovery');
 }
 const retired=path.join(path.dirname(lock),'.'+path.basename(lock)+'.retired-'+record.token);
 await rename(lock,retired);await rm(retired,{recursive:true});
}
async function cleanAbandonedMetadata(lock){
 if(!['linux','win32'].includes(process.platform))return;
 // This runs under the same OS gate as publication/retirement. No live holder
 // can be publishing one of these directories while this process owns the gate.
 const parent=path.dirname(lock),prefix='.'+path.basename(lock)+'.';
 for(const name of await readdir(parent)){
  if(!name.startsWith(prefix))continue;
  const suffix=name.slice(prefix.length),match=/^(?:creating|retired)-([a-f0-9-]{36})$/.exec(suffix);
  if(!match||!uuid.test(match[1]))continue;
  const candidate=path.join(parent,name),info=await lstat(candidate);
  if(!info.isDirectory()||info.isSymbolicLink())continue;
  const entries=await readdir(candidate,{withFileTypes:true});
  if(!entries.length){await rm(candidate,{recursive:true});continue;}
  let record;try{record=await readOwner(candidate);}catch{continue;}
  if(record.token!==match[1]||entries.some(entry=>!entry.isFile()||!['owner.json','session.json'].includes(entry.name)&&!/^owner\.[a-f0-9-]{36}\.tmp$/.test(entry.name)))continue;
  await rm(candidate,{recursive:true});
 }
}
export async function recoverOwnedLock(lock){
 try{await lstat(lock);}catch(error){if(error.code==='ENOENT')return false;throw error;}
 return gated(lock,async()=>{
  let record;try{record=await readOwner(lock);}catch{return false;}
  if(!await staleOwner(record))return false;
  await retire(lock,record);return true;
 });
}
export async function acquireOwnedLock(lock,kind='mutation'){
 const record=await owner(kind);
 return gated(lock,async()=>{
  await cleanAbandonedMetadata(lock);
  const existingInfo=await lstat(lock).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
  if(existingInfo){
   const occupied=Object.assign(Error('Resource lock already exists'),{code:'EEXIST'});
   let existing;try{existing=await readOwner(lock);}catch{throw occupied;}
   if(!await staleOwner(existing))throw occupied;
   await retire(lock,existing);
  }
  // Publish complete metadata atomically; a crash cannot leave a new empty lock.
  const staging=path.join(path.dirname(lock),'.'+path.basename(lock)+'.creating-'+record.token);
  await mkdir(staging,{mode:0o700});
  try{
   await writeFile(path.join(staging,'owner.json'),JSON.stringify(record),{flag:'wx',mode:0o600});
   await rename(staging,lock);
  }catch(error){await rm(staging,{recursive:true,force:true});throw error;}
  return record;
 });
}
export async function adoptOwnedLock(lock,token){
 return gated(lock,async()=>{
  const previous=await readOwner(lock);if(previous.token!==token||previous.kind!=='worker')throw Error('Supervisor lock identity changed');
  const record={...await owner('worker'),token};
  const temporary=path.join(lock,'owner.'+randomUUID()+'.tmp');
  await writeFile(temporary,JSON.stringify(record),{flag:'wx',mode:0o600});await rename(temporary,path.join(lock,'owner.json'));
 });
}
export async function releaseOwnedLock(lock,token){
 // A failed snapshot rollback can leave the resource directory at its journaled
 // recovery path. Preserve that original diagnostic and the relocated lock.
 try{await lstat(lock);}catch(error){if(error.code==='ENOENT')return;throw error;}
 return gated(lock,async()=>{
  let record;try{record=await readOwner(lock);}catch(error){if(error.code==='ENOENT')return;throw error;}
  if(record.token!==token)throw Error('Resource lock ownership changed; refusing cleanup');
  await retire(lock,record);
 });
}
