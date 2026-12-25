import {readFile,writeFile,rename} from 'node:fs/promises';
import {acquireOwnedLock,releaseOwnedLock} from './owned-lock.mjs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {validateHardware,macFor} from './hardware.mjs';
import {resolveNetworks} from './networks.mjs';
import {operationError} from './capabilities.mjs';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const hardware=nic=>({version:1,controller:'virtio',display:'VGA',bootOrder:'c',nics:[nic]});
export async function withNicRegistry(home,operation){
 const lock=path.join(home,'.nics.lock');
 const lease=await acquireOwnedLock(lock).catch(error=>{if(error.code==='EEXIST')throw operationError('conflict','Another manager is changing network interfaces, or lock ownership cannot be verified. Retry after it completes; preserve unresolved locks.');throw error;});
 try{return await operation();}finally{await releaseOwnedLock(lock,lease.token);}
}
export async function readNics(home){
 let registry;try{registry=JSON.parse(await readFile(path.join(home,'nics.json'),'utf8'));}catch(error){if(error.code==='ENOENT')return [];throw error;}
 if(registry.version!==1||!Array.isArray(registry.items))throw Error('Unsupported network interface registry; preserve nics.json for recovery.');
 const ids=new Set(),names=new Set();
 for(const row of registry.items){
  if(!uuid.test(row.id)||typeof row.mac!=='string'||typeof row.name!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(row.name)||ids.has(row.id)||names.has(row.name))throw Error('Invalid network interface registry; preserve nics.json for recovery.');
  validateHardware(hardware({id:row.id,mac:row.mac,model:row.model,network:row.network}));ids.add(row.id);names.add(row.name);
 }
 return registry.items;
}
export function nicAttachments(machines,id){return machines.filter(vm=>vm.hardware?.nics.some(nic=>nic.resourceId===id));}
export function validateNicReferences(config,registry,machines,vmId){
 const shared=new Set();
 for(const [index,nic] of config.nics.entries()){
  if(!nic.network.startsWith('shared:'))continue;
  const mac=(nic.mac??macFor(vmId,nic.id??index)).toLowerCase(),key=nic.network+':'+mac;
  if(shared.has(key)||machines.some(vm=>vm.id!==vmId&&vm.hardware?.nics.some((other,otherIndex)=>other.network===nic.network&&(other.mac??macFor(vm.id,other.id??otherIndex)).toLowerCase()===mac)))throw operationError('conflict','This shared network already has a NIC with MAC '+mac+'. Legacy VM addresses are preserved. While stopped, remove the conflicting NIC and add a new NIC or attach a new independent NIC resource to obtain a distinct address.');
  shared.add(key);
 }
 for(const nic of config.nics){
  if(!nic.resourceId){if(registry.some(row=>row.id===nic.id))throw operationError('conflict','This NIC identity belongs to an independent resource; retain its resource reference.');continue;}
  const resource=registry.find(row=>row.id===nic.resourceId);
  if(!resource)throw operationError('conflict','A referenced network interface is missing. Restore its registry entry or detach it while the VM is stopped.');
  if(nic.id!==resource.id||nic.model!==resource.model||nic.network!==resource.network||nic.mac!==resource.mac)throw operationError('conflict','A resource NIC must retain its model, network and MAC. Detach it before editing it on Network interfaces.');
  if(machines.some(vm=>vm.id!==vmId&&(vm.state==='unknown'||vm.hardware?.nics.some(entry=>entry.resourceId===resource.id))))throw operationError('conflict','This NIC is attached to another VM, or VM ownership is unresolved.');
 }
}
export async function changeNics(home,action,data,machines,networks,checkDevice=async()=>{}){
 // Caller holds the same registry lock as VM hardware writes and network removal.
 const rows=await readNics(home);
 if(action==='remove-nic'||action==='update-nic'){
  if(!rows.some(row=>row.id===data.nicId))throw Error('Unknown network interface resource');
  if(machines.some(vm=>vm.state==='unknown')||nicAttachments(machines,data.nicId).length)throw operationError('conflict','Detach the NIC from every VM first. Unresolved VM ownership also blocks editing and removal.');
 }
 if(action==='remove-nic'){
  await save(home,rows.filter(row=>row.id!==data.nicId));return {accepted:true};
 }
 if(!['nic','update-nic'].includes(action))throw Error('Unsupported network interface operation');
 if(action==='nic'&&data.nicId!==undefined)throw Error('Creating a NIC cannot select an existing resource identity. Use the guarded update action.');
 if(typeof data.name!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(data.name)||rows.some(row=>row.name===data.name&&row.id!==data.nicId))throw Error('Choose a unique NIC name starting with a letter, using letters, digits, underscores or hyphens.');
 const previous=rows.find(row=>row.id===data.nicId),id=previous?.id??randomUUID();
 const resource={...previous,id,name:data.name,model:data.model,network:data.network,mac:previous?.mac??macFor(id,'resource')};
 const config=validateHardware(hardware({id,model:resource.model,network:resource.network,mac:resource.mac}));resolveNetworks(config,networks);await checkDevice(config);
 await save(home,previous?rows.map(row=>row.id===id?resource:row):[...rows,resource]);return resource;
}
async function save(home,items){
 let previous={};try{previous=JSON.parse(await readFile(path.join(home,'nics.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
 await writeFile(path.join(home,'nics.tmp'),JSON.stringify({...previous,version:1,items}),{mode:0o600});await rename(path.join(home,'nics.tmp'),path.join(home,'nics.json'));
}
