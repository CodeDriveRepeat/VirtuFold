import {requireCapacity} from './host-capacity.mjs';
import {acquireOwnedLock,releaseOwnedLock} from './owned-lock.mjs';
import {mkdir,readdir,readFile,writeFile,lstat,cp,rename,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import path from 'node:path';
import {operationError} from './capabilities.mjs';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
async function exists(file){return lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e;});}
async function safeTree(dir){
 let bytes=0;
 for(const entry of await readdir(dir,{withFileTypes:true})){
  if(entry.name==='running.lock')continue;
  if(entry.isDirectory())bytes+=await safeTree(path.join(dir,entry.name));
  else if(!entry.isFile())throw Error('Snapshot contains a link or special file: '+entry.name);
  else bytes+=(await lstat(path.join(dir,entry.name))).size;
 }
 return bytes;
}
async function copyState(from,to,home,machines){
 await requireCapacity({storagePath:home,machines},{extraBytes:await safeTree(from)});
 await cp(from,to,{recursive:true,errorOnExist:true,force:false,mode:constants.COPYFILE_FICLONE,filter:file=>path.basename(file)!=='running.lock'});
}
export async function directSnapshots(home,row,action,data={},machines=[]){
 if(!uuid.test(row.id))throw Error('Invalid VM identity');
 const root=path.join(home,'snapshots',row.id),dir=path.join(home,row.id),journal=path.join(home,'.restore-'+row.id+'.json');
 if(await exists(journal))throw operationError('conflict','An interrupted restore requires recovery. Preserve the restore journal and recovery directory.');
 await mkdir(root,{recursive:true,mode:0o700});
 const read=async id=>{
  if(!uuid.test(id))throw Error('Invalid snapshot identity');
  const record=JSON.parse(await readFile(path.join(root,id,'snapshot.json'),'utf8'));
  if(record.version!==1||record.id!==id||record.vmId!==row.id||typeof record.name!=='string')throw Error('Snapshot ownership mismatch');
  return record;
 };
 if(action==='snapshots')return Promise.all((await readdir(root)).filter(id=>uuid.test(id)).map(read));
 if(row.state!=='shut off'||row.error)throw operationError('conflict','Shut down the VM before changing snapshots.');
 if(row.hardware.externalDisks.length||row.hardware.nics.some(n=>n.resourceId))throw operationError('unsupported','Detach independent disks and NIC resources before snapshot operations; their state is managed separately.');
 let lease=await acquireOwnedLock(path.join(dir,'running.lock')).catch(()=>{throw operationError('conflict','VM is busy or ownership is unresolved.');});
 try{
  if(action==='snapshot-create'){
   if(typeof data.name!=='string'||!data.name.trim()||data.name.length>100)throw Error('Enter a snapshot name of 1–100 characters.');
   const id=randomUUID(),staging=path.join(root,'.creating-'+id),record={version:1,id,vmId:row.id,name:data.name.trim(),createdAt:new Date().toISOString()};
   try{
    await mkdir(staging,{mode:0o700});await copyState(dir,path.join(staging,'state'),home,machines);
    await writeFile(path.join(staging,'snapshot.json'),JSON.stringify(record),{mode:0o600});await rename(staging,path.join(root,id));return record;
   }catch(error){await rm(staging,{recursive:true,force:true});throw error;}
  }
  await read(data.snapshotId);
  if(action==='snapshot-delete'){await rm(path.join(root,data.snapshotId),{recursive:true});return {accepted:true};}
  if(action!=='snapshot-restore')throw Error('Unsupported snapshot operation');
  const saved=path.join(root,data.snapshotId,'state'),profile=JSON.parse(await readFile(path.join(saved,'machine.json'),'utf8'));
  if(profile.id!==row.id||profile.hardware?.externalDisks?.length||profile.hardware?.nics?.some(n=>n.resourceId))throw Error('Snapshot VM ownership or independent resource references are invalid.');
  const staging=path.join(home,'.restoring-'+randomUUID()),recovery=path.join(home,'.before-restore-'+randomUUID());
  let moved=false,journaled=false;
  try{
   await copyState(saved,staging,home,machines);const restoredLease=await acquireOwnedLock(path.join(staging,'running.lock'));
   await writeFile(journal,JSON.stringify({version:1,id:row.id,staging,recovery}),{flag:'wx',mode:0o600});journaled=true;
   await rename(dir,recovery);moved=true;
   try{await rename(staging,dir);lease=restoredLease;}catch(error){await rename(recovery,dir);moved=false;throw error;}
   await rm(recovery,{recursive:true});await rm(journal);journaled=false;return {accepted:true};
  }catch(error){if(moved)throw Error('Restore needs recovery; preserve the journal and any remaining recovery files at '+recovery+'. '+error.message);throw error;}
  finally{if(!moved){await rm(staging,{recursive:true,force:true});if(journaled)await rm(journal);}}
 }finally{await releaseOwnedLock(path.join(dir,'running.lock'),lease.token);}
}
