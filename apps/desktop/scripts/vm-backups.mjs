// Original offline VM bundles. Hashes detect corruption, not an untrusted publisher.
import {createHash,randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import {open,lstat,mkdir,readdir,writeFile,rename,rm,realpath,statfs,chmod} from 'node:fs/promises';
import path from 'node:path';
import {acquireOwnedLock,releaseOwnedLock} from './owned-lock.mjs';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,digest=/^[a-f0-9]{64}$/;
const backends=['direct-qemu','libvirt'],reserve=64*1024**2;
const missing=async file=>{try{return await lstat(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}};
function exact(value,keys){return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));}
export function backupPath(value){
 if(typeof value!=='string'||value.length>512||value.includes('\\')||value.split('/').some(part=>! /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(part)||part.endsWith('.')||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))throw Error('Unsafe backup file path');return value;
}
async function regular(file){const info=await lstat(file);if(!info.isFile()||info.isSymbolicLink()||info.nlink!==1||!Number.isSafeInteger(info.size))throw Error('Backup files must be independent regular files: '+path.basename(file));return info;}
async function hashFile(file){
 const handle=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
 try{const before=await handle.stat();if(!before.isFile()||before.nlink!==1)throw Error('Unsafe backup file');const hash=createHash('sha256');for await(const chunk of handle.createReadStream({autoClose:false}))hash.update(chunk);const after=await handle.stat();if(before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ino!==after.ino)throw Error('Backup source changed while reading');return {bytes:after.size,sha256:hash.digest('hex')};}finally{await handle.close();}
}
async function copyIndependent(source,target){
 const input=await open(source,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));let output;
 try{const before=await input.stat();if(!before.isFile()||before.nlink!==1)throw Error('Backup source must be an independent regular file');output=await open(target,'wx',0o600);const buffer=Buffer.alloc(1024**2);let total=0;for(;;){const {bytesRead}=await input.read(buffer,0,buffer.length,null);if(!bytesRead)break;let offset=0;while(offset<bytesRead){const {bytesWritten}=await output.write(buffer,offset,bytesRead-offset,null);if(!bytesWritten)throw Error('Backup copy could not make progress');offset+=bytesWritten;}total+=bytesRead;}const after=await input.stat();if(total!==before.size||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ino!==after.ino)throw Error('Backup source changed while copying');await output.sync();}finally{await output?.close();await input.close();}
}
async function readManifest(file){const handle=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));try{const info=await handle.stat();if(!info.isFile()||info.nlink!==1||info.size>1024*1024)throw Error('Invalid or oversized backup manifest');return JSON.parse(await handle.readFile('utf8'));}finally{await handle.close();}}
async function syncFile(file){const handle=await open(file,'r+');try{await handle.sync();}finally{await handle.close();}}
async function syncDirectory(directory){if(process.platform==='win32')return;const handle=await open(directory,'r');try{await handle.sync();}finally{await handle.close();}}
async function syncTreeDirectories(directory){if(process.platform==='win32')return;for(const entry of await readdir(directory,{withFileTypes:true}))if(entry.isDirectory())await syncTreeDirectories(path.join(directory,entry.name));await syncDirectory(directory);}
async function available(directory,bytes,space=statfs){if(!Number.isSafeInteger(bytes)||bytes<0)throw Error('Invalid backup size');const info=await space(directory,{bigint:true});if(BigInt(bytes)+BigInt(reserve)>BigInt(info.bavail)*BigInt(info.bsize))throw Error('Insufficient free space for the VM backup or restore; leave at least 64 MiB free.');}
async function targetPath(value){if(typeof value!=='string'||!path.isAbsolute(value)||!path.basename(value)||path.basename(value)==='.'||path.basename(value)==='..')throw Error('Choose an absolute destination directory with an existing parent.');return path.join(await realpath(path.dirname(value)),path.basename(value));}
function publicationLock(target){return path.join(path.dirname(target),'.vm-backup-'+createHash('sha256').update(target).digest('hex')+'.lock');}
async function strictTree(root,expected){
 const rootInfo=await lstat(root);if(!rootInfo.isDirectory()||rootInfo.isSymbolicLink())throw Error('Backup directory must not be a link');const found=new Set(),directories=new Set(['']);
 for(const name of expected)for(let current=path.posix.dirname(name);current!=='.';current=path.posix.dirname(current))directories.add(current);
 async function visit(directory,prefix=''){for(const entry of await readdir(directory,{withFileTypes:true})){const relative=prefix?prefix+'/'+entry.name:entry.name,file=path.join(directory,entry.name);if(entry.isDirectory()){if(!directories.has(relative)||(await lstat(file)).isSymbolicLink())throw Error('Unexpected backup directory: '+relative);await visit(file,relative);}else{if(!expected.has(relative))throw Error('Unexpected backup file: '+relative);await regular(file);found.add(relative);}}}
 await visit(root);if(found.size!==expected.size)throw Error('Incomplete VM backup bundle');
}
function validateManifest(manifest){
 if(!exact(manifest,['format','version','id','backend','vmId','name','createdAt','metadata','files'])||manifest.format!=='virtufold-vm-backup'||manifest.version!==1||!uuid.test(manifest.id)||!uuid.test(manifest.vmId)||!backends.includes(manifest.backend)||typeof manifest.name!=='string'||!manifest.name.trim()||manifest.name.length>100||typeof manifest.createdAt!=='string'||!Number.isFinite(Date.parse(manifest.createdAt))||!manifest.metadata||typeof manifest.metadata!=='object'||Array.isArray(manifest.metadata)||!Array.isArray(manifest.files)||!manifest.files.length||manifest.files.length>4096)throw Error('Unsupported or invalid VM backup manifest');
 const names=new Set();let bytes=0;for(const entry of manifest.files){if(!exact(entry,['path','bytes','sha256'])||!Number.isSafeInteger(entry.bytes)||entry.bytes<0||!digest.test(entry.sha256))throw Error('Invalid backup file manifest');const name=backupPath(entry.path).toLowerCase();if(names.has(name))throw Error('Duplicate backup file path');names.add(name);bytes+=entry.bytes;}if(!Number.isSafeInteger(bytes))throw Error('Backup is too large');return bytes;
}
export async function inspectVmBackup(bundle,{backend}={}){
 if(typeof bundle!=='string'||!path.isAbsolute(bundle))throw Error('Choose an absolute VM backup directory.');const info=await lstat(bundle);if(!info.isDirectory()||info.isSymbolicLink())throw Error('Backup directory must not be a link');const root=await realpath(bundle),record=path.join(root,'manifest.json');await regular(record);const manifest=await readManifest(record),bytes=validateManifest(manifest);if(backend&&manifest.backend!==backend)throw Error('This VM backup belongs to a different backend.');
 await strictTree(root,new Set(['manifest.json',...manifest.files.map(entry=>'files/'+entry.path)]));for(const entry of manifest.files){const actual=await hashFile(path.join(root,'files',entry.path));if(actual.bytes!==entry.bytes||actual.sha256!==entry.sha256)throw Error('VM backup integrity check failed: '+entry.path);}return {manifest,root,payload:path.join(root,'files'),bytes};
}
export async function createVmBackup({destination,backend,vmId,name,metadata={},files,copyFile:copy=copyIndependent,space=statfs}){
 if(!backends.includes(backend)||!uuid.test(vmId)||!Array.isArray(files)||!files.length||files.length>4096)throw Error('Invalid VM backup request');const target=await targetPath(destination),lease=await acquireOwnedLock(publicationLock(target)),staging=path.join(path.dirname(target),'.vm-backup-creating-'+randomUUID());let published=false;
 try{
  if(await missing(target))throw Error('The backup destination already exists; choose a new directory.');const names=new Set();let bytes=0;for(const entry of files){const key=backupPath(entry.path).toLowerCase();if(names.has(key))throw Error('Duplicate backup file path');names.add(key);const info=await regular(entry.source);bytes+=Math.max(info.size,entry.estimatedBytes??0);}await available(path.dirname(target),bytes,space);
  await mkdir(staging,{mode:0o700});await mkdir(path.join(staging,'files'),{mode:0o700});const entries=[];
  for(const entry of files){const destination=path.join(staging,'files',entry.path);await mkdir(path.dirname(destination),{recursive:true,mode:0o700});await copy(entry.source,destination,entry);await regular(destination);await chmod(destination,0o600);await syncFile(destination);entries.push({path:entry.path,...await hashFile(destination)});}
  const manifest={format:'virtufold-vm-backup',version:1,id:randomUUID(),backend,vmId,name,createdAt:new Date().toISOString(),metadata,files:entries};validateManifest(manifest);await writeFile(path.join(staging,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});await syncFile(path.join(staging,'manifest.json'));await inspectVmBackup(staging,{backend});
  if(await missing(target))throw Error('The backup destination already exists; nothing was overwritten.');await syncTreeDirectories(staging);await rename(staging,target);published=true;await syncDirectory(path.dirname(target));return {...manifest,bundle:target};
 }finally{if(!published)await rm(staging,{recursive:true,force:true});await releaseOwnedLock(publicationLock(target),lease.token);}
}
export async function restoreVmBackup({bundle,target:requested,backend,validate=async()=>{},space=statfs}){
 const inspected=await inspectVmBackup(bundle,{backend}),target=await targetPath(requested),lease=await acquireOwnedLock(publicationLock(target)),staging=path.join(path.dirname(target),'.vm-backup-restoring-'+randomUUID());let published=false;
 try{
  if(await missing(target))throw Error('The VM identity already exists; restore never overwrites an existing VM.');if(target===inspected.root||target.startsWith(inspected.root+path.sep)||inspected.root.startsWith(target+path.sep))throw Error('Restore destination overlaps the backup bundle.');await available(path.dirname(target),inspected.bytes,space);await mkdir(staging,{mode:0o700});
  for(const entry of inspected.manifest.files){const destination=path.join(staging,entry.path);await mkdir(path.dirname(destination),{recursive:true,mode:0o700});await copyIndependent(path.join(inspected.payload,entry.path),destination);await regular(destination);await chmod(destination,0o600);await syncFile(destination);const actual=await hashFile(destination);if(actual.bytes!==entry.bytes||actual.sha256!==entry.sha256)throw Error('VM backup changed during restore: '+entry.path);}
  await strictTree(staging,new Set(inspected.manifest.files.map(entry=>entry.path)));await validate(staging,inspected.manifest);if(await missing(target))throw Error('The VM identity already exists; nothing was overwritten.');await syncTreeDirectories(staging);await rename(staging,target);published=true;await syncDirectory(path.dirname(target));return {...inspected.manifest,target};
 }finally{if(!published)await rm(staging,{recursive:true,force:true});await releaseOwnedLock(publicationLock(target),lease.token);}
}
