import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {realpath} from 'node:fs/promises';
import path from 'node:path';
import {exportVmDisk} from './vm-portability.mjs';
import {withNicRegistry} from './nics.mjs';
import {acquireOwnedLock,releaseOwnedLock,recoverOwnedLock} from './owned-lock.mjs';
export async function directExport(home,id,data,{list,qemuImg,run=promisify(execFile)}={}){
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))throw Error('Invalid VM identity');
 return withNicRegistry(home,async()=>{
 const vm=(await list()).find(vm=>vm.id===id);if(!vm||vm.managed===false||vm.state!=='shut off'||vm.error)throw Error('Export requires an owned stopped VM with resolved ownership.');
 const dir=path.join(home,id),lock=path.join(dir,'running.lock');await recoverOwnedLock(lock);const lease=await acquireOwnedLock(lock);
 try{ // VM start and mutations share the registry lease; the owned running lease proves no worker won the admission race.

 if(typeof data.destination!=='string'||!path.isAbsolute(data.destination))throw Error('Choose an absolute export destination');
 const root=await realpath(home),target=path.join(await realpath(path.dirname(data.destination)),path.basename(data.destination));if(target===root||target.startsWith(root+path.sep))throw Error('Export outside managed VM storage');
 const options={windowsHide:true,timeout:3600000,maxBuffer:1024*1024};
 return await exportVmDisk({source:path.join(dir,'disk.qcow2'),destination:target,format:data.format,inspect:async file=>JSON.parse((await run(qemuImg,['info','--output=json',file],options)).stdout),convert:async(source,dest,format)=>{await run(qemuImg,['convert','-f','qcow2','-O',format,source,dest],options);},compare:async(source,dest)=>{await run(qemuImg,['compare',source,dest],options);}});
 }finally{await releaseOwnedLock(lock,lease.token);}
 });
}
