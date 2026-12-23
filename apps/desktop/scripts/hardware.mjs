import {createHash} from 'node:crypto';
import {operationError} from './capabilities.mjs';

const choices = {
 controller:['virtio','ide','sata','nvme'], display:['VGA','virtio-vga'],
 nic:['virtio-net-pci','e1000e','rtl8139'], network:['Offline','Internet (NAT)'],
};
export function hardwareFor(row) {
 return row.hardware ?? {version:1,controller:'virtio',display:'VGA',bootOrder:row.media?'cd':'c',nics:row.network==='Offline'?[]:[{model:'virtio-net-pci',network:row.network,mac:'52:54:00:12:34:56'}]};
}
export const macFor=(identity,nic)=>'52:54:'+createHash('sha256').update(identity+':'+nic).digest('hex').slice(0,8).match(/../g).join(':');
const nvmeSerial=identity=>'VF-'+createHash('sha256').update(identity).digest('hex').slice(0,16);
export function validateHardware(value) {
 if(!value || value.version!==1)throw Error('Expected hardware schema version 1');
 for(const key of Object.keys(value))if(!['version','controller','display','bootOrder','nics','disks','externalDisks','tpm'].includes(key))throw Error('Unsupported hardware field: '+key);
 if(value.tpm!==undefined&&!['none','tpm-crb'].includes(value.tpm))throw Error('Choose no TPM or a TPM 2.0 CRB device');
 for(const key of ['controller','display'])if(!choices[key].includes(value[key]))throw Error('Unsupported '+key);
 if(!['c','dc','cd'].includes(value.bootOrder))throw Error('Boot order must be c (disk), dc (optical first), or cd (disk first)');
 if(!Array.isArray(value.nics) || value.nics.length>8)throw Error('Configure zero to eight NICs');
 for(const nic of value.nics){
  if(!nic || Object.keys(nic).some(key=>!['id','mac','model','network','resourceId'].includes(key)) || !choices.nic.includes(nic.model) || !(choices.network.includes(nic.network)||/^shared:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(nic.network)))throw Error('Choose a supported NIC model and network');
  if(nic.resourceId!==undefined&&!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(nic.resourceId))throw Error('Invalid independent NIC resource reference');
  if(nic.id!==undefined&&!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(nic.id))throw Error('Invalid NIC resource identity');
  if(nic.mac!==undefined&&(!/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(nic.mac)||(parseInt(nic.mac.slice(0,2),16)&1)))throw Error('Choose a unicast MAC address');
 }
 if(new Set(value.nics.filter(n=>n.id).map(n=>n.id)).size!==value.nics.filter(n=>n.id).length)throw Error('NIC identities must be unique');
 const disks=value.disks??[];
 if(!Array.isArray(disks)||disks.length>4)throw Error('Configure at most four additional disks');
 if(value.controller==='ide' && disks.length>2)throw Error('IDE supports at most two additional disks when optical media is reserved');
 const externalDisks=value.externalDisks??[];
 if(!Array.isArray(externalDisks)||externalDisks.some(id=>typeof id!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id))||new Set(externalDisks).size!==externalDisks.length||disks.length+externalDisks.length>4)throw Error('Configure at most four unique additional disks.');
 if(value.controller==='ide' && disks.length+externalDisks.length>2)throw Error('IDE supports at most two additional disks.');
 const ids=new Set();
 for(const disk of disks){
  if(!disk || Object.keys(disk).some(k=>!['id','size'].includes(k)) || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(disk.id) || !Number.isInteger(disk.size) || disk.size<1 || disk.size>512 || ids.has(disk.id))throw Error('Each additional disk requires a unique UUID and a size from 1 to 512 GiB');
  ids.add(disk.id);
 }
 return structuredClone({...value,disks,externalDisks});
}
export function hardwareArgs(hardware,media,rdpPort=null,networks={},identity="",externalFiles={},sshForward=false) {
 const h=validateHardware(hardware);
 let forwarded=false;
 const args=['-vga',h.display==='VGA'?'std':'virtio','-boot','order='+h.bootOrder+',menu=on'];
 if(h.controller==='sata')args.push('-device','ich9-ahci,id=storage','-drive','file=disk.qcow2,format=qcow2,if=none,id=system','-device','ide-hd,drive=system,bus=storage.0');
 else if(h.controller==='nvme')args.push('-drive','file=disk.qcow2,format=qcow2,if=none,id=system','-device','nvme,drive=system,id=nvme_system,serial='+nvmeSerial(identity||'legacy-system'));
 else args.push('-drive','file=disk.qcow2,format=qcow2,if='+h.controller);
 const files=[...h.disks.map(d=>'data-'+d.id+'.qcow2'),...h.externalDisks.map(id=>{if(!externalFiles[id])throw Error('Resolve independent disks before launch');return externalFiles[id].replaceAll(',',',,');})];
 const diskIdentities=[...h.disks.map(d=>d.id),...h.externalDisks];
 files.forEach((file,index)=>{
  if(h.controller==='sata')args.push('-drive','file='+file+',format=qcow2,if=none,id=data'+index,'-device','ide-hd,drive=data'+index+',bus=storage.'+(index+1));
  else if(h.controller==='nvme')args.push('-drive','file='+file+',format=qcow2,if=none,id=data'+index,'-device','nvme,drive=data'+index+',id=nvme_data'+index+',serial='+nvmeSerial(diskIdentities[index]));
  else args.push('-drive','file='+file+',format=qcow2,if='+h.controller+(h.controller==='ide'?',index='+(index===0?1:3):''));
 });
 if(!h.nics.some(n=>n.network!=='Offline'))args.push('-nic','none');
 h.nics.forEach((nic,index)=>{
  const mac=nic.mac?',mac='+nic.mac:identity?',mac='+macFor(identity,nic.id??index):'';
  if(nic.network.startsWith('shared:')){
   const network=networks[nic.network];
   if(!network || !Number.isInteger(network.dataPort) || network.dataPort<1 || network.dataPort>65535)throw Error('Resolve shared network switch port before launch');
   args.push('-netdev','socket,id=net'+index+',connect=127.0.0.1:'+network.dataPort,'-device',nic.model+',netdev=net'+index+',id=nic'+index+mac);
   return;
  }
  if(nic.network==='Offline')args.push('-device',nic.model+',id=nic'+index+mac);
  else {
   const forward=!forwarded?(rdpPort?',hostfwd=tcp:127.0.0.1:'+rdpPort+'-:3389':'')+(sshForward?',hostfwd=tcp:127.0.0.1:0-:22':''):'';
   forwarded=true;
   args.push('-netdev','user,id=net'+index+forward,'-device',nic.model+',netdev=net'+index+',id=nic'+index+mac);
  }
 });
 if(media)args.push('-cdrom','installer.iso');
 return args;
}
export async function checkHardware(binary,hardware,run) {
 const h=validateHardware(hardware);
 const devices=(await run(binary,['-device','help'],{windowsHide:true,timeout:10000,maxBuffer:1024*1024})).stdout;
 if(h.nics.some(n=>n.network.startsWith('shared:'))){
  const backends=(await run(binary,['-netdev','help'],{windowsHide:true,timeout:10000,maxBuffer:16384})).stdout;
  if(!/\bsocket\b/.test(backends))throw operationError('unsupported','Installed QEMU lacks the socket network backend required for shared isolated networks.');
 }
 const required=[h.display,...h.nics.map(n=>n.model),...(h.controller==='sata'?['ich9-ahci','ide-hd']:h.controller==='nvme'?['nvme']:[]),...(h.tpm==='tpm-crb'?['tpm-crb']:[])];
 for(const device of required)if(!devices.includes('"'+device+'"'))throw operationError('unsupported','Installed QEMU does not provide device '+device+'. Install a QEMU build with this device or change the hardware while shut down.');
}
