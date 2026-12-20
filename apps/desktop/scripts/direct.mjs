// Desktop builds without libvirt use one QEMU child per persistent profile.
import {execFile,spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {promisify} from 'node:util';
import {createInterface} from 'node:readline';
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
  if(!(await lstat(dir)).isDirectory())throw Error('Expected a VM directory');
  const profile=JSON.parse(await readFile(path.join(dir,'machine.json'),'utf8'));
  if(profile.id!==id) throw Error('Invalid VM identity');
  rows.push({...profile,state:running.has(id)?'running':'shut off',disk:path.join(dir,'disk.qcow2'),iso:path.join(dir,'installer.iso'),networks:[profile.network]});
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
 const child=spawn(binary('qemu-system-x86_64'),args,{cwd:dir,windowsHide:true});
 running.set(row.id,child);
 let reason='';
 child.stderr.on('data',data=>{reason=(reason+data).slice(-1024)});
 child.stdin.on('error',()=>{});
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{child.kill();reject(Error('QEMU startup timed out'))},30000);
  const finish=err=>{
    clearTimeout(timer);
    if(!running.delete(row.id))return;
    rmdir(lock).catch(error=>console.error(error.message));
    reject(err);
  };
  child.once('error',finish);
  child.once('exit',()=>finish(Error(reason||'QEMU exited')));
  createInterface({input:child.stdout}).on('line',line=>{
    try{
      const event=JSON.parse(line);
      if(event.QMP)child.stdin.write('{"execute":"qmp_capabilities"}\n');
      if('return' in event){clearTimeout(timer);resolve()}
    }catch{ /* Discard non-protocol diagnostics. */ }
  });
 });
}
export async function direct(action,id,data){
 const rows=await list();
 if(action==='list')return rows;
 if(action==='inventory'){
  const disks=[],volumes=[];
  for(const row of rows){
    disks.push({vm:row.name,target:'vda',kind:'disk',file:row.disk});
    volumes.push({name:row.name+'.qcow2',size:row.size*2**30,file:row.disk});
    if(row.media){
      disks.push({vm:row.name,target:'cdrom',kind:'cdrom',file:row.iso});
      volumes.push({name:row.name+'.iso',size:row.bytes,file:row.iso});
    }
  }
  return {direct:true,machines:rows,networks:modes.map(name=>({id:name,name,active:true,mode:name,ranges:[]})),nics:[],volumes,disks};
 }
 if(action==='create'){
  validate(data);
  if(!modes.includes(data.network)||rows.some(r=>r.name===data.name))throw Error('Check the network and use a unique VM name.');
  const {name,cpu,ram,size,network}=data;
  id=randomUUID();
  const dir=path.join(home,id);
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
    return {id};
  }catch(error){await removeFiles(dir);throw error}
 }
 const row=rows.find(v=>v.id===id);
 if(!row)throw Error('Unknown machine');
 const dir=path.join(home,id);
 const child=running.get(id);
 if(child){
   if(!['shutdown','reboot'].includes(action))throw Error('Shut down the VM first');
   child.stdin.write(JSON.stringify({execute:action==='reboot'?'system_reset':'system_powerdown'})+'\n');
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
