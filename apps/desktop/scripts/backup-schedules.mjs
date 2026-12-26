import {mkdir,readFile,writeFile,rename,lstat,chmod,open,readdir,unlink,rmdir} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {acquireOwnedLock,releaseOwnedLock,recoverOwnedLock} from './owned-lock.mjs';
export function createBackupScheduler({directory,listVms,createBackup,inspectBackup,now=()=>Date.now(),checkpoint=async()=>{}}){
 const file=path.join(directory,'schedules.json');let busy=false,timer;
 async function load(){try{const info=await lstat(file);if(!info.isFile()||info.size>2*1024*1024||info.isSymbolicLink()||(process.platform!=='win32'&&(info.mode&0o077)))throw Error('Backup schedule configuration must be owner-only');const rows=JSON.parse(await readFile(file,'utf8'));if(!Array.isArray(rows)||rows.length>1000||rows.some(r=>!r||!/^[a-f0-9-]{36}$/.test(r.vmId)||!Number.isInteger(r.intervalHours)||r.intervalHours<1||r.intervalHours>8760||!Number.isInteger(r.retain)||r.retain<1||r.retain>30||!Number.isFinite(r.nextRun)||!Array.isArray(r.points)||r.points.length>10000||r.points.some(p=>!p||!/^[a-f0-9-]{36}$/.test(p.id)||!/^[a-f0-9-]{36}$/.test(p.manifestId))||!validPruning(r)))throw Error('Invalid backup schedule configuration');return rows;}catch(e){if(e.code==='ENOENT')return [];throw e;}}
 async function save(rows){await mkdir(directory,{recursive:true,mode:0o700});const temp=file+'.'+randomUUID();await writeFile(temp,JSON.stringify(rows),{mode:0o600,flag:'wx'});const handle=await open(temp,'r+');try{await handle.sync();}finally{await handle.close();}await rename(temp,file);if(process.platform!=='win32'){const parent=await open(directory,'r');try{await parent.sync();}finally{await parent.close();}}}
 async function configure({vmId,intervalHours=24,retain=3}){if(!/^[a-f0-9-]{36}$/.test(vmId)||!Number.isInteger(intervalHours)||intervalHours<1||intervalHours>8760||!Number.isInteger(retain)||retain<1||retain>30)throw Error('Choose a VM, interval of 1–8760 hours and retention of 1–30.');if(busy)throw Error('Backup scheduler is busy; retry.');const rows=await load(),old=rows.find(r=>r.vmId===vmId);const row={...old,vmId,intervalHours,retain,enabled:true,nextRun:old?.enabled===false?now():old?.nextRun??now(),points:old?.points??[]};await save([...rows.filter(r=>r.vmId!==vmId),row]);return row;}
 const identity=stat=>({device:String(stat.dev),inode:String(stat.ino),created:String(stat.birthtimeNs)});
 const sameIdentity=(a,b)=>a&&b&&['device','inode','created'].every(key=>a[key]===b[key]);
 const relativePath=value=>typeof value==='string'&&value.length>0&&!value.includes('\\')&&!value.startsWith('/')&&value.split('/').every(part=>part&&part!=='.'&&part!=='..');
 const validIdentity=value=>value&&['device','inode','created'].every(key=>typeof value[key]==='string'&&/^\d+$/.test(value[key]))&&value.inode!=='0';
 function validPruning(row){
  const value=row.pruning;if(!value)return true;
  return value.version===1&&value.vmId===row.vmId&&value.id===row.points[0]?.id&&value.manifestId===row.points[0]?.manifestId&&validIdentity(value.root)&&Array.isArray(value.entries)&&value.entries.length<=10000&&value.entries.every(entry=>entry&&relativePath(entry.path)&&['file','directory'].includes(entry.kind)&&validIdentity(entry.identity)&&(entry.kind==='directory'||Number.isSafeInteger(entry.bytes)&&entry.bytes>=0&&/^[a-f0-9]{64}$/.test(entry.sha256)))&&new Set(value.entries.map(entry=>entry.path)).size===value.entries.length;
 }
 async function hashPointFile(file,expected){
  if(expected.size>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Recovery point file is too large for safe retention');
  const handle=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
  try{
   const opened=await handle.stat({bigint:true});
   if(!opened.isFile()||!sameIdentity(identity(opened),identity(expected))||opened.size!==expected.size||opened.mtimeNs!==expected.mtimeNs)throw Error('Recovery point changed during verification; retention stopped');
   const hash=createHash('sha256');let bytes=0n;
   for await(const chunk of handle.createReadStream({autoClose:false})){bytes+=BigInt(chunk.length);if(bytes>expected.size)throw Error('Recovery point changed during verification; retention stopped');hash.update(chunk);}
   const after=await handle.stat({bigint:true});
   if(bytes!==expected.size||after.size!==expected.size||after.mtimeNs!==expected.mtimeNs)throw Error('Recovery point changed during verification; retention stopped');
   return hash.digest('hex');
  }finally{await handle.close();}
 }
 async function observePoint(root){
  const top=await lstat(root,{bigint:true});if(!top.isDirectory()||top.isSymbolicLink()||top.ino===0n)throw Error('Recovery point directory identity is unresolved; retention stopped');const entries=[];
  async function walk(directory,relative=''){
   for(const name of (await readdir(directory)).sort()){
    const key=relative?relative+'/'+name:name;if(!relativePath(key))throw Error('Unsafe recovery point path; retention stopped');const file=path.join(directory,name),before=await lstat(file,{bigint:true});if(before.isSymbolicLink()||before.ino===0n||!before.isDirectory()&&!before.isFile())throw Error('Unknown recovery point filesystem entry; retention stopped');
    if(before.isDirectory()){entries.push({path:key,kind:'directory',identity:identity(before)});await walk(file,key);}
    else{const sha256=await hashPointFile(file,before),after=await lstat(file,{bigint:true});if(!sameIdentity(identity(before),identity(after))||before.size!==after.size||before.mtimeNs!==after.mtimeNs)throw Error('Recovery point changed during verification; retention stopped');entries.push({path:key,kind:'file',identity:identity(before),bytes:Number(before.size),sha256});}
   }
  }
  await walk(root);if(entries.length>10000)throw Error('Recovery point contains too many entries for safe retention');return {root:identity(top),entries};
 }
 async function deleteRecordedPoint(root,pending,row){
  const recorded=new Map(pending.entries.map(entry=>[entry.path,entry]));
  const present=async file=>lstat(file,{bigint:true}).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
  async function checked(relative){
   const top=await present(root);if(!top)return null;
   if(!top.isDirectory()||top.isSymbolicLink()||!sameIdentity(identity(top),pending.root))throw Error('Pending recovery point directory identity changed; retention stopped');
   const parts=relative.split('/');let current=root;
   for(let index=0;index<parts.length;index++){
    current=path.join(current,parts[index]);const info=await present(current);if(!info)return null;
    const expected=recorded.get(parts.slice(0,index+1).join('/'));
    if(!expected||info.isSymbolicLink()||!sameIdentity(identity(info),expected.identity)||(expected.kind==='directory'?!info.isDirectory():!info.isFile()))throw Error('Pending recovery point contents changed; retention stopped');
    if(index===parts.length-1)return info;
   }
  }
  // Delete only journaled entries. Recursive rm could remove an unrecorded file
  // added after observation; rmdir instead preserves it and stops retention.
  for(const entry of pending.entries.filter(item=>item.kind==='file')){
   const before=await checked(entry.path);if(!before)continue;
   const file=path.join(root,entry.path),sha256=await hashPointFile(file,before),after=await checked(entry.path);
   if(!after||Number(after.size)!==entry.bytes||sha256!==entry.sha256||before.size!==after.size||before.mtimeNs!==after.mtimeNs)throw Error('Pending recovery point contents changed; retention stopped');
   await unlink(file);await checkpoint('prune-file-deleted',{vmId:row.vmId,id:pending.id,target:root,path:entry.path});
  }
  for(const entry of pending.entries.filter(item=>item.kind==='directory').sort((a,b)=>b.path.split('/').length-a.path.split('/').length))if(await checked(entry.path))await rmdir(path.join(root,entry.path));
  const remaining=await present(root);if(remaining){if(!remaining.isDirectory()||remaining.isSymbolicLink()||!sameIdentity(identity(remaining),pending.root))throw Error('Pending recovery point directory identity changed; retention stopped');await rmdir(root);}
 }
 async function finishPruning(row,rows){
  if(!row.pruning)return;if(!validPruning(row))throw Error('Invalid pending retention state; preserve recovery points');const pending=row.pruning,target=path.join(directory,'points',pending.id);let present;
  try{present=await lstat(target);}catch(error){if(error.code!=='ENOENT')throw error;}
  if(present){
   const observed=await observePoint(target);if(!sameIdentity(observed.root,pending.root))throw Error('Pending recovery point directory identity changed; retention stopped');
   const authorized=new Map(pending.entries.map(entry=>[entry.path,entry]));
   for(const entry of observed.entries){const expected=authorized.get(entry.path);if(!expected||entry.kind!==expected.kind||!sameIdentity(entry.identity,expected.identity)||entry.kind==='file'&&(entry.bytes!==expected.bytes||entry.sha256!==expected.sha256))throw Error('Pending recovery point contents changed; retention stopped');}
   await checkpoint('prune-before-delete',{vmId:row.vmId,id:pending.id,target});await deleteRecordedPoint(target,pending,row);
  }
  await checkpoint('prune-deleted',{vmId:row.vmId,id:pending.id,target});
  if(process.platform!=='win32'){const handle=await open(path.dirname(target),'r');try{await handle.sync();}finally{await handle.close();}}
  row.points.shift();delete row.pruning;row.error='';await save(rows);await checkpoint('prune-committed',{vmId:row.vmId,id:pending.id,target});
 }
 async function prune(row,rows){
  while(row.points.length>row.retain){
   if(!row.pruning){const point=row.points[0],target=path.join(directory,'points',point.id),checked=await inspectBackup(target);if(checked.manifest.id!==point.manifestId||checked.manifest.vmId!==row.vmId)throw Error('Recovery point ownership mismatch');const observed=await observePoint(target);row.pruning={version:1,vmId:row.vmId,id:point.id,manifestId:point.manifestId,...observed};await save(rows);await checkpoint('prune-prepared',{vmId:row.vmId,id:point.id,target});}
   await finishPruning(row,rows);
  }
 }
 async function tick(){if(busy)return;busy=true;try{const rows=await load();for(const row of rows){if(row.pruning){try{await finishPruning(row,rows);}catch(error){row.error=error.message;await save(rows);continue;}}if(row.enabled===false||row.nextRun>now())continue;try{await prune(row,rows);if(Buffer.byteLength(JSON.stringify(rows))>1024*1024)throw Error('Backup schedule index is at capacity; reduce retention or use a separate backup workflow.');const vm=(await listVms()).find(v=>(v.id??v.uuid)===row.vmId);if(!vm||vm.error||!['stopped','shut off','Shutoff'].includes(vm.state??vm.status))throw Error('Scheduled offline backup waits for a confirmed stopped VM.');const id=randomUUID(),bundle=path.join(directory,'points',id);await mkdir(path.dirname(bundle),{recursive:true,mode:0o700});const parent=await lstat(path.dirname(bundle));if(parent.isSymbolicLink()||!parent.isDirectory())throw Error('Recovery point directory must not be a link');await createBackup(row.vmId,bundle);const checked=await inspectBackup(bundle);if(checked.manifest.vmId!==row.vmId)throw Error('Backup VM identity mismatch');row.points.push({id,manifestId:checked.manifest.id,bundle});row.lastSuccess=now();row.error='';await save(rows);await prune(row,rows);}catch(e){row.error=e.message;}row.lastAttempt=now();row.nextRun=now()+(row.error?Math.min(row.intervalHours*3600000,300000):row.intervalHours*3600000);await save(rows);}}finally{busy=false;}}
 async function locked(task){await mkdir(directory,{recursive:true,mode:0o700});const info=await lstat(directory);if(info.isSymbolicLink()||!info.isDirectory())throw Error('Schedule directory must not be a link');await chmod(directory,0o700);await recoverOwnedLock(path.join(directory,'scheduler.lock'));const lease=await acquireOwnedLock(path.join(directory,'scheduler.lock'));try{return await task();}finally{await releaseOwnedLock(path.join(directory,'scheduler.lock'),lease.token);}}
 const guardedTick=()=>locked(tick);
 return {configure:value=>locked(()=>configure(value)),list:load,remove:vmId=>locked(async()=>{const rows=await load(),row=rows.find(r=>r.vmId===vmId);if(row)row.enabled=false;await save(rows);}),tick:guardedTick,start(){if(!timer){timer=setInterval(()=>void guardedTick().catch(()=>{}),60000);timer.unref?.();void guardedTick().catch(()=>{});}},stop(){clearInterval(timer);timer=undefined;}};
}
