import {launchSupervisor,contact} from './session.mjs';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {acquireOwnedLock,releaseOwnedLock,recoverOwnedLock} from './owned-lock.mjs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {operationError} from './capabilities.mjs';
import {windowsBridgeStatus} from './windows-bridge.mjs';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export function cidrRange(value){
 if(typeof value!=='string'||!/^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(value))throw Error('Enter an IPv4 network in CIDR notation.');
 const [address,bits]=value.split('/'),parts=address.split('.').map(Number),prefix=Number(bits);
 if(parts.some(n=>n>255)||prefix<8||prefix>30)throw Error('Use IPv4 octets from 0 to 255 and a prefix from /8 to /30.');
 const number=parts.reduce((v,n)=>v*256+n,0),size=2**(32-prefix);
 if(number%size)throw Error('CIDR must start at the network address.');
 return {start:number,end:number+size-1};
}
const ipv4=number=>[24,16,8,0].map(shift=>Math.floor(number/2**shift)%256).join('.');
export function natSettings(cidr){
 const range=cidrRange(cidr);
 if(range.end-range.start<31)throw Error('Shared NAT requires a subnet of /27 or larger for its DHCP pool.');
 return {gateway:ipv4(range.start+1),dns:ipv4(range.start+2),dhcp:ipv4(range.start+4),dhcpEnd:ipv4(range.start+19)};
}
export async function readVNets(home){
 try{
  const rows=JSON.parse(await readFile(path.join(home,'vnets.json'),'utf8'));
  if(!Array.isArray(rows)||rows.some(n=>!uuid.test(n.id)||typeof n.name!=='string'))throw Error('Invalid VNet registry');
  for(const row of rows)cidrRange(row.cidr);
  return rows;
 }catch(error){if(error.code==='ENOENT')return [];throw error;}
}
async function save(home,name,rows){
 await writeFile(path.join(home,name+'.tmp'),JSON.stringify(rows),{mode:0o600});
 await rename(path.join(home,name+'.tmp'),path.join(home,name+'.json'));
}
const validVlan=id=>Number.isInteger(id)&&id>=1&&id<=4094;
function checkVlan(rows,tag,exceptId){
 if(!validVlan(tag))throw Error('Choose a VLAN ID from 1 to 4094.');
 if(rows.some(row=>row.mode==='vlan'&&row.vlan===tag&&row.id!==exceptId))throw operationError('conflict','This host-local VLAN ID already exists.');
}
export async function readNetworks(home){
 let rows;
 try{rows=JSON.parse(await readFile(path.join(home,'networks.json'),'utf8'));}catch(error){if(error.code==='ENOENT')return [];throw Error('Cannot read shared network registry: '+error.message);}
 if(!Array.isArray(rows) || rows.some(n=>!uuid.test(n.id)||typeof n.name!=='string'||(n.mode==='vlan'&&!validVlan(n.vlan))))throw Error('Invalid shared network registry; restore networks.json from backup.');
 return rows;
}
export async function changeNetwork(home,action,data,machines,{bridgeAdapters=[]}={}){
 if(['remove-network','update-vlan'].includes(action)&&typeof data.id==='string')data={...data,id:data.id.replace(/^shared:/,'')};
 const lock=path.join(home,'.networks.lock');
 const lease=await acquireOwnedLock(lock).catch(error=>{if(error.code==='EEXIST')throw operationError('conflict','Another manager is editing shared networks, or lock ownership cannot be verified. Retry after it completes.');throw error;});
 try{
  let rows=await readNetworks(home);
  const vnets=await readVNets(home);
  if(action==='vnet'){
   if(typeof data.name!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(data.name))throw Error('Choose a VNet name using letters, digits, underscores or hyphens.');
   if(vnets.some(n=>n.name===data.name))throw operationError('conflict','Choose a unique VNet name.');
   const range=cidrRange(data.cidr);
   if(vnets.some(n=>{const other=cidrRange(n.cidr);return range.start<=other.end&&other.start<=range.end;}))throw operationError('conflict','VNet address spaces must not overlap.');
   const vnet={id:randomUUID(),name:data.name,cidr:data.cidr};vnets.push(vnet);await save(home,'vnets',vnets);return {accepted:true,id:vnet.id};
  }
  if(action==='remove-vnet'){
   if(!vnets.some(n=>n.id===data.id))throw Error('Unknown VNet');
   if(rows.some(n=>n.vnetId===data.id))throw operationError('conflict','Remove all child subnets first.');
   await save(home,'vnets',vnets.filter(n=>n.id!==data.id));return {accepted:true};
  }
  if(action==='network'||action==='subnet'){
   if(typeof data.name!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(data.name))throw Error('Use a network name starting with a letter, followed by up to 62 letters, digits, underscores or hyphens.');
   if(rows.some(n=>n.name===data.name))throw operationError('conflict','Choose a unique network name.');
   if(!['isolated','internal','nat','bridged','vlan'].includes(data.mode))throw operationError('unsupported','Choose isolated, shared NAT, or a validated prepared Windows TAP bridge.');
   if(data.vlan!==undefined&&data.mode!=='vlan')throw Error('Choose access VLAN mode to assign a VLAN ID.');
   const network={id:randomUUID(),name:data.name,transport:'tcp'};
   if(data.mode==='vlan'){
    if(action!=='network'||data.cidr)throw Error('Create a host-local VLAN as a layer 2 network.');
    checkVlan(rows,data.vlan);Object.assign(network,{mode:'vlan',vlan:data.vlan});
   }
   if(data.mode==='bridged'){
    if(action==='subnet')throw operationError('unsupported','Bridged LANs use external addressing, not a VNet CIDR. Create a bridged VM network instead.');
    if(!uuid.test(data.bridgeAdapterId)||!bridgeAdapters.some(adapter=>adapter.id===data.bridgeAdapterId&&adapter.available))throw operationError('unsupported','Select a verified prepared TAP bridge with an active Ethernet uplink. Recheck the host prerequisites.');
    if(rows.some(row=>row.bridgeAdapterId===data.bridgeAdapterId))throw operationError('conflict','This TAP adapter already belongs to a VM network. Attach additional VM NICs to that shared network instead.');
    Object.assign(network,{mode:'bridged',bridgeAdapterId:data.bridgeAdapterId});
   }
   if(action==='subnet'){
    const parent=vnets.find(n=>n.id===data.vnetId);if(!parent)throw Error('Choose an existing parent VNet.');
    const range=cidrRange(data.cidr),parentRange=cidrRange(parent.cidr);
    if(range.start<parentRange.start||range.end>parentRange.end)throw Error('The subnet must fit within its parent VNet.');
    if(rows.some(n=>n.cidr&&(()=>{const other=cidrRange(n.cidr);return range.start<=other.end&&other.start<=range.end;})()))throw operationError('conflict','Subnet address spaces must not overlap.');
    if(data.mode==='nat')natSettings(data.cidr);
    Object.assign(network,{vnetId:parent.id,cidr:data.cidr,mode:data.mode==='nat'?'nat':'internal'});
   }else if(data.mode==='nat'){
    throw Error('Create shared NAT as a subnet within a VNet with an explicit CIDR.');
   }
   rows.push(network);
  }else {
   if(!rows.some(n=>n.id===data.id))throw Error('Unknown shared network');
   if(machines.some(m=>m.state==='unknown'||m.hardware?.nics.some(n=>n.network==='shared:'+data.id)))throw operationError('conflict','Detach this network from all VMs first. Unknown VM profiles also block removal.');
   if(action==='update-vlan'){
    const current=rows.find(n=>n.id===data.id);
    if(current.mode!=='vlan'||current.vlan!==data.previousVlan)throw operationError('conflict','Refresh the VLAN before editing it.');
    checkVlan(rows,data.vlan,current.id);
   }else if(!['remove-network','remove-subnet'].includes(action))throw Error('Unknown network action.');
   const dir=path.join(home,'networks',data.id);
   await recoverOwnedLock(path.join(dir,'running.lock'));
   await contact(dir,data.id,'shutdown').catch(error=>{if(error.code!=='ENOENT')throw error;});
   if(action==='update-vlan')rows.find(n=>n.id===data.id).vlan=data.vlan;
   else rows=rows.filter(n=>n.id!==data.id);
  }
  await save(home,'networks',rows);
  return {accepted:true,...(['network','subnet'].includes(action)?{id:rows.at(-1).id}:{})};
 }finally{await releaseOwnedLock(lock,lease.token);}
}
export function resolveNetworks(hardware,networks){
 const resolved={};
 for(const nic of hardware.nics){
  if(!nic.network.startsWith('shared:'))continue;
  const network=networks.find(n=>'shared:'+n.id===nic.network);
  if(!network)throw operationError('conflict','A selected shared network no longer exists. Shut down and edit the VM NIC selection.');
  resolved[nic.network]=network;
 }
 return resolved;
}

export async function ensureNetwork(home,network,binary){
 const dir=path.join(home,'networks',network.id);await mkdir(dir,{recursive:true,mode:0o700});
 let surviving=false;
 try {await launchSupervisor(dir,network.id,binary,[network],'./network-switch.mjs');}
 catch(error){if(error.code!=='EEXIST')throw error;surviving=true;}
 for(let attempt=0;attempt<20;attempt++){
  try{
   const status=await contact(dir,network.id);
   if(status.state!=='running')throw Error(status.error||'Shared network is not running');
   if(network.mode==='vlan'&&status.vlan!==network.vlan)throw Error('The running switch VLAN differs from its saved configuration.');
   if(network.mode==='bridged'&&status.bridgeAdapterId!==network.bridgeAdapterId)throw Error('The surviving bridge worker does not match the selected adapter. Preserve its state and reconcile the network before restarting it.');
   if(network.mode==='bridged'&&surviving){const bridge=await windowsBridgeStatus(binary);if(!bridge.adapters.some(adapter=>adapter.id===network.bridgeAdapterId&&adapter.available))throw operationError('unsupported','The configured TAP bridge is unavailable. '+bridge.reason);}
   if(!Number.isInteger(status.dataPort)||status.dataPort<1||status.dataPort>65535)throw Error('Invalid network switch data port');
   return {...network,dataPort:status.dataPort};
  }catch(error){
   if(error.outcome==='unsupported')throw error;
   if(error.code!=='ENOENT'||attempt===19)throw operationError('conflict','Shared network ownership is unresolved. Check its switch process before retrying: '+error.message);
   await new Promise(resolve=>setTimeout(resolve,100));
  }
 }
}
