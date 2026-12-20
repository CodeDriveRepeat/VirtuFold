// Desktop builds without libvirt use one QEMU child per persistent profile.
import {execFile,spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {promisify} from 'node:util';
import {monitor} from './qmp.mjs';
import {mkdir,readFile,readdir,writeFile,rename,copyFile,unlink,rmdir,open,lstat} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validate} from './persistent-vms.mjs';

const home=path.join(homedir(),'VMs','Veyra');
const runtime=fileURLToPath(new URL('../qemu/', import.meta.url));
const binary=name=>path.join(runtime,name+(process.platform==='win32'?'.exe':''));
const running=new Map();
const validId=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const modes=['Offline','Internet (NAT)'];
async function list(){
 await mkdir(home,{recursive:true,mode:0o700});
 const rows=[];
 for(const id of (await readdir(home)).filter(v=>validId.test(v))){
  const dir=path.join(home,id);
  try{
   if(!(await lstat(dir)).isDirectory())throw Error('Expected a VM directory');
   const profile=JSON.parse(await readFile(path.join(dir,'machine.json'),'utf8'));
   const {name,cpu,ram,size,network,media,bytes}=profile;
   const disk=path.join(dir,'disk.qcow2'),iso=path.join(dir,'installer.iso');
   validate({name,cpu,ram,size,iso});
   if(profile.id!==id || !modes.includes(network) || typeof media!=='boolean' || !Number.isSafeInteger(bytes) || bytes<0)
    throw Error('Invalid VM profile');
   const session=running.get(id);
   const locked=await lstat(path.join(dir,'running.lock')).catch(error=>{
    if(error.code!=='ENOENT')throw error;
   });
   const error=session?.error || session?.qmp.error || (!session && locked ? 'VM ownership is unresolved. Check for a surviving QEMU process.' : undefined);
   const state=error?'unknown':session?.state ?? 'shut off';
   rows.push({id,name,cpu,ram,size,network,media,bytes,state,error,disk,iso,networks:[network]});
  }catch{
   rows.push({id,name:id,state:'unknown',networks:[],error:'Cannot read VM profile. Check the VM folder and machine.json.'});
  }
 }
 return rows;
}
async function launch(row,dir){
 const args=['-name',row.name,'-accel','tcg','-m',String(row.ram),'-smp',String(row.cpu),'-drive','file=disk.qcow2,format=qcow2,if=virtio','-nic',row.network===modes[1]?'user,model=virtio-net-pci':'none','-qmp','stdio'];
 if(process.platform==='darwin')args.push('-L',path.join(runtime,'share'));
 if(row.media)args.push('-cdrom','installer.iso','-boot','order=cd,menu=on');
 // An interrupted manager must never mistake a surviving guest for a stopped VM.
 const lock=path.join(dir,'running.lock');
 await mkdir(lock);
 let child;
 try{
  child=spawn(binary('qemu-system-x86_64'),args,{cwd:dir,windowsHide:true});
 }catch(error){
  await rmdir(lock);
  throw error;
 }
 const session={qmp:monitor(child),state:'starting'};
 running.set(row.id,session);
 // Only process termination releases ownership. Monitor loss alone is inconclusive.
 session.closed=new Promise(resolve=>{
  function release(){
   if(running.get(row.id)!==session)return;
   running.delete(row.id);
   rmdir(lock).catch(error=>console.error(error.message)).then(resolve);
  }
  child.once('exit',release);
  child.once('close',release); // Failed spawn can skip exit.
 });
 try{
  await session.qmp.ready();
  if(session.qmp.error || running.get(row.id)!==session)throw Error(session.qmp.error||'QEMU exited during startup');
  session.state='running';
 }catch(error){
  session.error=error.message;
  throw error;
 }
}
export async function direct(action,id,data){
 const rows=await list();
 if(action==='list')return rows;
 if(action==='inventory'){
  const disks=[],volumes=[];
  for(const row of rows){
    if(!row.disk)continue;
    disks.push({vm:row.name,target:'vda',kind:'disk',file:row.disk});
    volumes.push({name:row.name+'.qcow2',size:row.size*2**30,file:row.disk});
    if(row.media){
      disks.push({vm:row.name,target:'cdrom',kind:'cdrom',file:row.iso});
      volumes.push({name:row.name+'.iso',size:row.bytes,file:row.iso});
    }
  }
  return {direct:true,machines:rows,networks:[],networkModes:modes,nics:[],volumes,disks};
 }
 if(action==='create'){
  validate(data);
  if(!modes.includes(data.network)||rows.some(r=>r.name===data.name))throw Error('Check the network and use a unique VM name.');
  const {name,cpu,ram,size,network}=data;
  id=randomUUID();
  const dir=path.join(home,'.creating-'+id);
  await mkdir(dir,{mode:0o700});
  try{
    const media=path.join(dir,'installer.iso');
    await copyFile(data.iso,media);
    const file=await open(media,'r');
    let bytes;
    try{
     bytes=(await file.stat()).size;
     const signature=Buffer.alloc(5);await file.read(signature,0,5,32769);
     if(signature.toString()!=='CD001')throw Error('Expected ISO 9660 media');
    }finally{await file.close()}
    await promisify(execFile)(binary('qemu-img'),['create','-f','qcow2','disk.qcow2',size+'G'],{cwd:dir,windowsHide:true});
    await writeFile(path.join(dir,'machine.json'),JSON.stringify({id,name,cpu,ram,size,network,bytes,media:true}));
    await rename(dir,path.join(home,id));
    return {id};
  }catch(error){await removeFiles(dir);throw error}
 }
 const row=rows.find(v=>v.id===id);
 if(!row)throw Error('Unknown machine');
 const dir=path.join(home,id);
 if(row.error)throw Error(row.error);
 const session=running.get(id);
 if(session){
   if(session.state!=='running'||!['shutdown','reboot'].includes(action))throw Error('Shut down the VM first');
   await session.qmp.control(action);
   if(action==='shutdown')await session.closed;
 }else if(action==='start')await launch(row,dir);
 else if(action==='eject'||action==='remove'){
   const lock=path.join(dir,'running.lock');
   await mkdir(lock);
   try{
    if(action==='remove')await removeFiles(dir,false);
    else{
   await writeFile(path.join(dir,'machine.tmp'),JSON.stringify({...row,media:false}));
   await rename(path.join(dir,'machine.tmp'),path.join(dir,'machine.json'));
    }
   }finally{await rmdir(lock)}
   if(action==='remove')await rmdir(dir);
 }
 else throw Error('Unsupported VM action');
 return {accepted:true};
}
async function removeFiles(dir,removeDir=true){
 for(const name of ['disk.qcow2','installer.iso','machine.json']){
   try{await unlink(path.join(dir,name))}catch(error){if(error.code!=='ENOENT')throw error}
 }
 if(removeDir)await rmdir(dir);
}
