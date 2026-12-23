import {requireCapacity} from './host-capacity.mjs';
import {readFile,writeFile,rename,mkdir,open,unlink} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {operationError} from './capabilities.mjs';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export async function readStorage(home){
 let rows;
 try{rows=JSON.parse(await readFile(path.join(home,'storage.json'),'utf8'));}catch(error){if(error.code==='ENOENT')return [];throw error;}
 if(!Array.isArray(rows)||rows.some(d=>!uuid.test(d.id)||d.name!=='virtufold-data-'+d.id+'.qcow2'||!Number.isInteger(d.size)||d.size<1||d.size>512))throw Error('Invalid independent disk registry; restore storage.json from backup.');
 return rows;
}
export const diskFile=(home,id)=>path.join(home,'storage',id+'.qcow2');
export function resolveStorage(home,hardware,registry,machines,vmId){
 const resolved={};
 for(const id of hardware.externalDisks??[]){
  const disk=registry.find(d=>d.id===id);if(!disk)throw Error('An attached independent disk is missing from the storage registry.');
  if(machines.some(m=>m.id!==vmId&&(m.state==='unknown'||m.hardware?.externalDisks?.includes(id))))throw operationError('conflict','An independent disk is attached to another VM or ownership is unknown.');
  resolved[id]=diskFile(home,id);
 }
 return resolved;
}
export async function changeStorage(home,binary,action,data,machines){
 let rows=await readStorage(home);
 if(action==='disk'){
  if(!Number.isInteger(data.size)||data.size<1||data.size>512)throw Error('Choose a disk size from 1 to 512 GiB.');
  await requireCapacity({storagePath:home,machines},{size:data.size});
  const id=randomUUID(),disk={id,name:'virtufold-data-'+id+'.qcow2',size:data.size},file=diskFile(home,id);
  await mkdir(path.dirname(file),{recursive:true,mode:0o700});const reserved=await open(file,'wx');await reserved.close();
  try{
   await promisify(execFile)(binary,['create','-f','qcow2',file,disk.size+'G'],{windowsHide:true});
   rows.push(disk);await save(home,rows);return disk;
  }catch(error){await unlink(file);throw error;}
 }
 const disk=rows.find(d=>d.name===data.name);if(!disk)throw Error('This disk is not owned by VirtuFold.');
 if(machines.some(m=>m.state==='unknown'||m.hardware?.externalDisks?.includes(disk.id)))throw operationError('conflict','Detach the disk from every VM first. Unknown VM ownership also blocks removal.');
 await unlink(diskFile(home,disk.id)).catch(error=>{if(error.code!=='ENOENT')throw error;});rows=rows.filter(d=>d.id!==disk.id);await save(home,rows);return {accepted:true};
}
async function save(home,rows){
 await writeFile(path.join(home,'storage.tmp'),JSON.stringify(rows),{mode:0o600});
 await rename(path.join(home,'storage.tmp'),path.join(home,'storage.json'));
}
