import {availableParallelism,totalmem,freemem,homedir} from 'node:os';
import {readFile,writeFile,mkdir,lstat,rename,statfs,unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {operationError} from './capabilities.mjs';
export const defaultReserve={memoryMiB:2048,cpuThreads:0,diskGiB:5};
const MiB=1024**2,GiB=1024**3;
const policyFile=()=>path.join(homedir(),'VirtuFold','host-reserve.json');
export function validateReserve(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['memoryMiB','cpuThreads','diskGiB'].includes(k)))throw Error('Invalid host reserve settings.');
 for(const [key,min,max] of [['memoryMiB',512,1048576],['cpuThreads',0,4096],['diskGiB',1,1048576]])if(!Number.isSafeInteger(value[key])||value[key]<min||value[key]>max)throw Error(`Host reserve ${key} must be ${min}–${max}.`);
 return {...value};
}
export async function readReserve(file=policyFile()){
 try{if(!(await lstat(file)).isFile())throw Error('Host reserve settings must be a regular file.');return validateReserve(JSON.parse(await readFile(file,'utf8')))}catch(error){if(error.code==='ENOENT')return {...defaultReserve};throw error}
}
export async function saveReserve(value,file=policyFile()){
 const reserve=validateReserve(value);await mkdir(path.dirname(file),{recursive:true,mode:0o700});const info=await lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e});if(info&&!info.isFile())throw Error('Host reserve settings must be a regular file.');
 const temp=file+'.'+randomUUID()+'.tmp';try{await writeFile(temp,JSON.stringify(reserve,null,2)+'\n',{mode:0o600,flag:'wx'});await rename(temp,file)}finally{await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e})}return reserve;
}
export async function filesystemCapacity(directory){
 let current=path.resolve(directory);for(;;){try{const data=await statfs(current,{bigint:true});return {location:directory,totalBytes:Number(data.blocks*data.bsize),availableBytes:Number(data.bavail*data.bsize)}}catch(error){if(error.code!=='ENOENT'||path.dirname(current)===current)throw error;current=path.dirname(current)}}
}

function byteField(info,name){const match=info.match(new RegExp('^'+name+':\\s+(\\d+)(?:\\s|$)','m'));const value=Number(match?.[1]);if(!Number.isSafeInteger(value)||value<0)throw Error('Storage capacity is unavailable.');return value;}
async function diskCommitments(home,machines){
 const {readStorage,diskFile}=await import('./storage.mjs');
 const disks=(await readStorage(home)).map(d=>({file:diskFile(home,d.id),size:d.size}));
 for(const vm of machines){if(vm.error)throw Error('Resolve unknown VM storage before deploying.');disks.push({file:vm.disk,size:vm.size},...(vm.ownedDisks??[]).map(d=>({file:path.join(home,vm.id,'data-'+d.id+'.qcow2'),size:d.size})));}
 let bytes=0;for(const disk of disks){if(!Number.isSafeInteger(disk.size)||disk.size<1)throw Error('Invalid VM disk capacity.');const info=await lstat(disk.file);if(!info.isFile())throw Error('VM disk must be a regular file.');bytes+=Math.max(0,disk.size*GiB-(Number.isSafeInteger(info.blocks)?info.blocks*512:0));}return bytes;
}

export function capacitySnapshot({threads,memoryBytes,availableMemoryBytes,storage,reserve,machines=[]}){
 if(![threads,memoryBytes,availableMemoryBytes].every(n=>Number.isSafeInteger(n)&&n>=0)||threads<1||memoryBytes<1)throw Error('Invalid host capacity measurements.');
 if(storage&&(![storage.totalBytes,storage.availableBytes,storage.committedBytes??0].every(n=>Number.isSafeInteger(n)&&n>=0)||storage.availableBytes>storage.totalBytes))throw Error('Invalid storage capacity measurements.');
 const active=machines.filter(vm=>vm.state!=='shut off');let cpuAssigned=0,memoryAssigned=0;const problems=[];
 for(const vm of active){if(vm.error||!['running','paused','blocked','in shutdown','pmsuspended','idle'].includes(vm.state)||!Number.isInteger(vm.cpu)||vm.cpu<1||!Number.isInteger(vm.ram)||vm.ram<1){problems.push('Resolve unknown VM resource usage before deploying.');continue}cpuAssigned+=vm.cpu;memoryAssigned+=vm.ram*MiB}
 const memoryReserved=reserve.memoryMiB*MiB,storageReserved=reserve.diskGiB*GiB;
 if(storage&&(storage.availableBytes-(storage.committedBytes??0))<storageReserved)problems.push('Free VM storage is below the minimum host disk reserve.');
 return {checkedAt:new Date().toISOString(),reserve,problems,cpu:{total:threads,assigned:cpuAssigned,budget:Math.max(0,threads-reserve.cpuThreads-cpuAssigned)},memory:{totalBytes:memoryBytes,availableBytes:availableMemoryBytes,assignedBytes:memoryAssigned,budgetBytes:Math.max(0,Math.min(memoryBytes-memoryReserved-memoryAssigned,availableMemoryBytes-memoryReserved-memoryAssigned))},storage:storage?{...storage,budgetBytes:Math.max(0,storage.availableBytes-storageReserved-(storage.committedBytes??0))}:null};
}
export async function hostCapacity({machines=[],storagePath=path.join(homedir(),'VMs/VirtuFold'),vir,reserveFile}={}){
 try{
  const reserve=await readReserve(reserveFile);let storage,storageError;
  try{if(vir){const info=await vir('pool-info','default','--bytes');storage={location:'libvirt pool: default',totalBytes:byteField(info,'Capacity'),availableBytes:byteField(info,'Available'),committedBytes:0};
    for(const name of (await vir('vol-list','default','--name')).split('\n').filter(Boolean)){const volume=await vir('vol-info',name,'--pool','default','--bytes');storage.committedBytes+=Math.max(0,byteField(volume,'Capacity')-byteField(volume,'Allocation'));}
   }else {storage=await filesystemCapacity(storagePath);storage.committedBytes=await diskCommitments(storagePath,machines);}}catch(error){storageError='VM storage capacity unavailable: '+error.message}
  const constrained=!vir?(process.constrainedMemory?.()||0):0;const total=constrained?Math.min(totalmem(),constrained):totalmem();let available=process.availableMemory?.()??freemem();
  if(vir&&process.platform==='linux'){const info=await readFile('/proc/meminfo','utf8');const match=info.match(/^MemAvailable:\s+(\d+) kB/m);if(!match)throw Error('Host available memory is unavailable.');available=Number(match[1])*1024}
  const result=capacitySnapshot({threads:availableParallelism(),memoryBytes:total,availableMemoryBytes:Math.min(total,available),storage,reserve,machines});if(storageError)result.problems.push(storageError);return result;
 }catch(error){return {checkedAt:new Date().toISOString(),error:error.message}}
}
export function assessCapacity(capacity,requests){
 if(!Array.isArray(requests)||!requests.length||requests.length>64)throw Error('Provide 1–64 deployment requests.');
 const required={cpu:0,memoryBytes:0,storageBytes:0};for(const row of requests){if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).some(k=>!['cpu','ram','size','extraBytes','name'].includes(k))||(row.name!==undefined&&(typeof row.name!=='string'||!row.name.trim()||row.name.length>100)))throw Error('Invalid deployment resource request.');for(const key of ['cpu','ram','size','extraBytes'])if(row[key]!==undefined&&(!Number.isSafeInteger(row[key])||row[key]<0||row[key]>Number.MAX_SAFE_INTEGER/64))throw Error('Invalid deployment resource request.');required.cpu+=row.cpu??0;required.memoryBytes+=(row.ram??0)*MiB;required.storageBytes+=(row.size??0)*GiB+(row.extraBytes??0)}
 if(!Object.values(required).every(Number.isSafeInteger))throw Error('Deployment resource request is too large.');
 if(new Set(requests.filter(r=>r.name!==undefined).map(r=>r.name)).size!==requests.filter(r=>r.name!==undefined).length)throw Error('Deployment VM names must be unique.');
 const problems=capacity.error?[capacity.error]:[...capacity.problems];const checks=[];
 for(const [name,amount,available,unit] of [['CPU',required.cpu,capacity.cpu?.budget,'logical CPUs'],['Memory',required.memoryBytes,capacity.memory?.budgetBytes,'GiB'],['Storage',required.storageBytes,capacity.storage?.budgetBytes,'GiB']]){
  if(!amount)continue;const passed=Number.isFinite(available)&&amount<=available;const format=n=>unit==='GiB'?(n/GiB).toFixed(2):String(n);checks.push({resource:name,required:amount,available:available??null,passed});if(!passed)problems.push(`${name} requires ${format(amount)} ${unit}; ${available===undefined?'capacity unavailable':format(available)+' '+unit+' available for deployment'} after the host reserve and VM commitments.`)
 }
 return {ready:!problems.length,checks,problems,capacity};
}
// Offline metadata changes allocate no CPU/RAM; only increases and newly created disks need admission.
export function configurationAllocation(vm,cpu,ram,disks){
 return {cpu:cpu>vm.cpu?cpu:0,ram:ram>vm.ram?ram:0,size:disks.filter(disk=>!(vm.ownedDisks??[]).some(existing=>existing.id===disk.id)).reduce((sum,disk)=>sum+disk.size,0)};
}
export async function requireCapacity(options,request){const result=assessCapacity(await hostCapacity(options),[request]);if(!result.ready){const error=operationError('conflict','Host preflight failed: '+result.problems.join(' '));error.preflight=result;throw error}return result}
export async function libvirtMachines(vir){
 const ids=(await vir('list','--all','--uuid')).split('\n').filter(Boolean),rows=[];
 await Promise.all(Array.from({length:Math.min(4,ids.length)},async()=>{for(;;){const id=ids.shift();if(!id)break;if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid host VM inventory.');const info=await vir('dominfo',id);const number=label=>Number(info.match(new RegExp('^'+label+':\\s+(\\d+)','m'))?.[1]);rows.push({id,name:info.match(/^Name:\s+(.+)$/m)?.[1],state:info.match(/^State:\s+(.+)$/m)?.[1],cpu:number('CPU\\(s\\)'),ram:number('Max memory')/1024})}}));return rows;
}
