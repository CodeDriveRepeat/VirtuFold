// Desktop builds without libvirt use one QEMU child per persistent profile.
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {promisify} from 'node:util';
import {launchSupervisor,contact} from './session.mjs';
import {probeAccelerators,requireAccelerator} from './accelerators.mjs';
import {mkdir,readFile,readdir,writeFile,rename,copyFile,unlink,rmdir,open,lstat} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validate} from './persistent-vms.mjs';
import {contracts,requireOperation,operationError} from './capabilities.mjs';

const home=path.join(homedir(),'VMs','VirtuFold');
const runtime=fileURLToPath(new URL('../qemu/', import.meta.url));
const binary=name=>path.join(runtime,name+(process.platform==='win32'?'.exe':''));
const qemu=binary('qemu-system-x86_64');
const firmware=process.platform==='darwin'?['-L',path.join(runtime,'share')]:[];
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
   const {name,cpu,ram,size,network,media,bytes,accelerator='tcg'}=profile;
   const disk=path.join(dir,'disk.qcow2'),iso=path.join(dir,'installer.iso');
   validate({name,cpu,ram,size,iso});
   if(profile.id!==id || typeof accelerator!=='string' || !modes.includes(network) || typeof media!=='boolean' || !Number.isSafeInteger(bytes) || bytes<0)
    throw Error('Invalid VM profile');
   const locked=await lstat(path.join(dir,'running.lock')).catch(error=>{
    if(error.code!=='ENOENT')throw error;
   });
   const ownership=locked ? await contact(dir,id).catch(()=>({
    state:'unknown',error:'VM ownership is unresolved. Check for a surviving QEMU process.'
   })) : {state:'shut off'};
   rows.push({id,name,cpu,ram,size,network,media,bytes,accelerator,...ownership,disk,iso,networks:[network]});
  }catch{
   rows.push({id,name:id,state:'unknown',networks:[],error:'Cannot read VM profile. Check the VM folder and machine.json.'});
  }
 }
 return rows;
}
async function launch(row,dir){
 const accelerator=await requireAccelerator(qemu,row.accelerator,firmware);
 const args=[...firmware,'-name',row.name,'-accel',accelerator,'-m',String(row.ram),'-smp',String(row.cpu),'-drive','file=disk.qcow2,format=qcow2,if=virtio','-nic',row.network===modes[1]?'user,model=virtio-net-pci':'none','-qmp','stdio'];
 if(row.media)args.push('-cdrom','installer.iso','-boot','order=cd,menu=on');
 await launchSupervisor(dir,row.id,qemu,args);
}
export async function direct(action,id,data,probe=probeAccelerators){
 requireOperation(contracts.direct,action==='inventory'?'host':'vm',action);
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
  return {direct:true,capabilities:contracts.direct,machines:rows,networks:[],networkModes:modes,accelerators:await probe(qemu,firmware),nics:[],volumes,disks};
 }
 if(action==='create'){
  validate(data);
  if(!modes.includes(data.network))throw operationError('unsupported','Choose a network mode explicitly.');
  if(rows.some(r=>r.name===data.name))throw operationError('conflict','Use a unique VM name.');
  const {name,cpu,ram,size,network}=data;
  const accelerator=await requireAccelerator(qemu,data.accelerator,firmware);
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
    await writeFile(path.join(dir,'machine.json'),JSON.stringify({id,name,cpu,ram,size,network,accelerator,bytes,media:true}));
    await rename(dir,path.join(home,id));
    return {id};
  }catch(error){await removeFiles(dir);throw error}
 }
 const row=rows.find(v=>v.id===id);
 if(!row)throw Error('Unknown machine');
 const dir=path.join(home,id);
 if(row.error)throw operationError('conflict',row.error);
 if(row.state!=='shut off'){
   if(row.state!=='running'||!['shutdown','reboot'].includes(action))throw operationError('conflict','Shut down the VM first');
   await contact(dir,id,action,row.generation);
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
