import {readFile,readdir,lstat,realpath,copyFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {createVmBackup,inspectVmBackup,restoreVmBackup} from './vm-backups.mjs';
import {acquireOwnedLock,releaseOwnedLock,recoverOwnedLock} from './owned-lock.mjs';
import {withNicRegistry} from './nics.mjs';
import {readNetworks,readVNets,resolveNetworks,cidrRange,natSettings} from './networks.mjs';
import {hardwareFor,validateHardware} from './hardware.mjs';
import {validate} from './persistent-vms.mjs';
import {checkTpmState} from './tpm.mjs';
import {requireCapacity} from './host-capacity.mjs';
import {validateWindows11,validateRdpPort} from './firmware.mjs';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const exists=async file=>{try{return await lstat(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}};
const canonical=value=>JSON.stringify(value&&typeof value==='object'?Array.isArray(value)?value.map(v=>JSON.parse(canonical(v))):Object.fromEntries(Object.keys(value).sort().map(key=>[key,JSON.parse(canonical(value[key]))])):value);
const networkHash=network=>createHash('sha256').update(canonical(network)).digest('hex');

async function profileState(dir,id,{allowLock=false}={}){
 const profile=JSON.parse(await readFile(path.join(dir,'machine.json'),'utf8'));
 if(!uuid.test(id)||profile.id!==id||!['linux-bios','windows10-uefi','windows11'].includes(profile.guestProfile??'linux-bios')||!['Offline','Internet (NAT)'].includes(profile.network)&&!/^shared:[a-f0-9-]{36}$/.test(profile.network)||typeof profile.media!=='boolean'||!Number.isSafeInteger(profile.bytes)||profile.bytes<0)throw Error('Invalid backed-up VM ownership or profile');
 validate({...profile,guestProfile:'linux-bios',iso:path.join(dir,'installer.iso')});
 const hardware=validateHardware(hardwareFor(profile));
 validateRdpPort(profile.rdpPort??null);
 if(typeof (profile.accelerator??'tcg')!=='string')throw Error('Invalid saved accelerator');
 if(profile.guestProfile==='windows10-uefi'&&(profile.ram<2048||profile.size<32))throw Error('Invalid Windows UEFI resource profile');
 if(profile.guestProfile==='windows11'){validateWindows11({...profile,hardware});if(!profile.firmwareConfig)throw Error('Windows 11 backup requires its persistent protected firmware.');}
 if(hardware.externalDisks.length||hardware.nics.some(n=>n.resourceId))throw Error('Detach independent disks and NIC resources before backup or restore; their state is not captured.');
 const owned=profile.ownedDisks??[];if(!Array.isArray(owned))throw Error('Invalid owned disk registry');
 if(new Set(owned.map(d=>d.id)).size!==owned.length)throw Error('Duplicate owned disk identity');
 for(const disk of owned)validateHardware({...hardware,controller:'virtio',disks:[disk],externalDisks:[]});
 if(hardware.disks.some(d=>!owned.some(saved=>saved.id===d.id&&saved.size===d.size)))throw Error('An attached disk is not owned by this VM');
 const required=new Set(['machine.json','disk.qcow2',...owned.map(d=>'data-'+d.id+'.qcow2')]);
 if(profile.media)required.add('installer.iso');
 if(['windows10-uefi','windows11'].includes(profile.guestProfile)){
  required.add('uefi-code.fd');required.add(profile.firmwareConfig?'uefi-vars.json':'uefi-vars.fd');
  if(profile.firmwareConfig){if(profile.firmwareConfig.version!==1||profile.firmwareConfig.mode!=='protected-uefi'||profile.firmwareConfig.transport!=='pio'||!/^[a-f0-9]{64}$/.test(profile.firmwareConfig.codeSha256??'')||createHash('sha256').update(await readFile(path.join(dir,'uefi-code.fd'))).digest('hex')!==profile.firmwareConfig.codeSha256)throw Error('Persistent protected firmware identity is invalid');JSON.parse(await readFile(path.join(dir,'uefi-vars.json'),'utf8'));}
 }
 if(profile.provisioning){
  required.add('cloud-init.iso');required.add('provisioning-key.json');
  const keys=JSON.parse(await readFile(path.join(dir,'provisioning-key.json'),'utf8'));
  if(keys.version!==1||keys.id!==id||keys.username!==profile.provisioning.username||!/^[a-f0-9]{64}$/.test(keys.hostHash??'')||typeof keys.clientKey!=='string'||!keys.clientKey)throw Error('Cloud-init readiness identity is incomplete');
 }
 const tpm=await exists(path.join(dir,'tpm.json'));
 if(tpm||hardware.tpm==='tpm-crb'){await checkTpmState(dir,id);required.add('tpm.json');}
 const allowed=new Set([...required,'installer.iso','uefi-code.fd','uefi-vars.fd','uefi-vars.json','tpm.json','NVChip','cloud-init.iso','provisioning-key.json']);
 const files=[];
 async function walk(directory,prefix=''){
  for(const entry of await readdir(directory,{withFileTypes:true})){
   if(!prefix&&entry.name==='running.lock'&&allowLock)continue;
   const name=prefix+entry.name,source=path.join(directory,entry.name),info=await lstat(source);
   if(info.isSymbolicLink()||!info.isFile()&&!info.isDirectory()||info.isFile()&&info.nlink!==1)throw Error('VM backup cannot contain links or special files: '+name);
   if(info.isDirectory()){
    if(name!=='tpm-state')throw Error('Unexpected or active VM state: '+name);
    await walk(source,'tpm-state/');
   }else{
    if(name==='tpm-state/.lock')continue; // swtpm advisory lock file carries no persistent TPM state.
    if(!allowed.has(name)&&!/^tpm-state\/tpm2-00\.(?:permall|volatilestate|savestate)$/.test(name))throw Error('Unexpected or incomplete VM state: '+name);
    files.push({path:name,source});required.delete(name);
   }
  }
 }
 await walk(dir);if(required.size)throw Error('VM backup is incomplete: '+[...required].join(', '));
 return {profile,hardware,files,disks:[{path:'disk.qcow2',size:profile.size},...owned.map(d=>({path:'data-'+d.id+'.qcow2',size:d.size}))]};
}
async function diskInfo(binary,file,run){
 const info=JSON.parse((await run(binary,['info','--output=json',file],{windowsHide:true,timeout:30000,maxBuffer:1024*1024})).stdout);
 const details=info['format-specific']?.data;
 if(info.format!=='qcow2'||!Number.isSafeInteger(info['virtual-size'])||info['virtual-size']<1||info['backing-filename']||info['full-backing-filename']||info.encrypted||details?.['data-file']||details?.encrypt)throw Error('Backups require standalone unencrypted qcow2 disks without backing chains or external data files.');
 await run(binary,['check','-f','qcow2',file],{windowsHide:true,timeout:300000,maxBuffer:65536});return info;
}
function validateNetworkDefinition(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['id','name','transport','mode','vnetId','cidr','bridgeAdapterId'].includes(key))||!uuid.test(value.id)||typeof value.name!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(value.name)||!['isolated','internal','nat','bridged'].includes(value.mode)||value.transport!==undefined&&value.transport!=='tcp'||value.vnetId!==undefined&&!uuid.test(value.vnetId)||value.bridgeAdapterId!==undefined&&!uuid.test(value.bridgeAdapterId))throw Error('Unsupported network recovery definition');
 if(value.cidr!==undefined)cidrRange(value.cidr);
 if(value.vnetId&&!value.cidr)throw Error('Subnet recovery definition is missing its CIDR');
 if(value.mode==='nat')natSettings(value.cidr);
 if(value.mode==='bridged'&&(!value.bridgeAdapterId||value.cidr!==undefined||value.vnetId!==undefined)||value.mode!=='bridged'&&value.bridgeAdapterId!==undefined)throw Error('Invalid bridge recovery definition');
 return value;
}
function validateVNetDefinition(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='cidr,id,name'||!uuid.test(value.id)||typeof value.name!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(value.name))throw Error('Unsupported VNet recovery definition');cidrRange(value.cidr);return value;
}
function dependencies(state,networks,vnets){
 resolveNetworks(state.hardware,networks);
 const refs=new Set([state.profile.network,state.profile.provisioning?.primaryNetwork,...state.hardware.nics.map(n=>n.network)].filter(n=>typeof n==='string'&&n.startsWith('shared:')));
 return [...refs].sort().map(reference=>{
  const selected=networks.find(n=>'shared:'+n.id===reference);if(!selected)throw Error('The VM refers to an unknown shared network.');validateNetworkDefinition(selected);
  let parentVnet=null;
  if(selected.vnetId){const parent=vnets.find(v=>v.id===selected.vnetId);if(!parent)throw Error('The VM refers to an unknown parent VNet.');validateVNetDefinition(parent);const subnet=cidrRange(selected.cidr),range=cidrRange(parent.cidr);if(subnet.start<range.start||subnet.end>range.end)throw Error('The saved subnet does not fit its parent VNet');parentVnet={id:parent.id,sha256:networkHash(parent),definition:structuredClone(parent)};}
  return {id:selected.id,sha256:networkHash(selected),definition:structuredClone(selected),parentVnet};
 });
}
function checkDependencies(saved,current){
 if(!Array.isArray(saved))throw Error('Invalid backup network dependencies');
 const ids=new Set();
 for(const entry of saved){
  if(!entry||Object.keys(entry).sort().join(',')!=='definition,id,parentVnet,sha256'||!uuid.test(entry.id)||ids.has(entry.id)||!/^[a-f0-9]{64}$/.test(entry.sha256)||entry.definition?.id!==entry.id||networkHash(validateNetworkDefinition(entry.definition))!==entry.sha256)throw Error('Invalid backup network recovery definition or checksum');ids.add(entry.id);
  const parent=entry.parentVnet;
  if(entry.definition.vnetId){if(!parent||Object.keys(parent).sort().join(',')!=='definition,id,sha256'||parent.id!==entry.definition.vnetId||parent.definition?.id!==parent.id||!/^[a-f0-9]{64}$/.test(parent.sha256)||networkHash(validateVNetDefinition(parent.definition))!==parent.sha256)throw Error('Invalid backup parent VNet recovery definition or checksum');const subnet=cidrRange(entry.definition.cidr),range=cidrRange(parent.definition.cidr);if(subnet.start<range.start||subnet.end>range.end)throw Error('Backup subnet does not fit its parent VNet');}else if(parent!==null)throw Error('Unexpected parent VNet recovery definition');
 }
 if(canonical(saved)!==canonical(current))throw Error('Restore requires the original shared network definitions; missing or changed networks are not recreated automatically.');
}
export async function directBackups(home,action,id,data,{list,qemuImg,run=promisify(execFile),capacity=requireCapacity,space}={}){
 if(!['backup-create','backup-restore'].includes(action))throw Error('Unsupported VM backup action');
 return withNicRegistry(home,async()=>{
  const machines=await list(),networks=await readNetworks(home),vnets=await readVNets(home);
  if(action==='backup-create'){
   const row=machines.find(vm=>vm.id===id);
   if(!row||row.managed===false||row.state!=='shut off'||row.error)throw Error('Back up only an owned, fully stopped VM with resolved ownership.');
   const dir=path.join(home,id),root=await realpath(home);
   if(typeof data.destination!=='string'||!path.isAbsolute(data.destination))throw Error('Choose an absolute backup destination outside VM storage.');
   const destination=path.join(await realpath(path.dirname(data.destination)),path.basename(data.destination));
   if(destination===root||destination.startsWith(root+path.sep))throw Error('Choose a backup destination outside VM storage.');
   const lease=await acquireOwnedLock(path.join(dir,'running.lock'));
   try{
    await recoverOwnedLock(path.join(dir,'tpm-state','.active'));
    if(await exists(path.join(dir,'tpm-state','.active')))throw Error('TPM ownership is unresolved; backup was refused.');
    const state=await profileState(dir,id,{allowLock:true}),saved=dependencies(state,networks,vnets),disks=new Set(state.disks.map(d=>d.path));
    for(const disk of state.disks){const entry=state.files.find(f=>f.path===disk.path),info=await diskInfo(qemuImg,entry.source,run);if(info['virtual-size']!==disk.size*1024**3)throw Error('Disk virtual capacity does not match its owned profile.');entry.estimatedBytes=Math.ceil(info['virtual-size']*1.02)+1024**2;}
    return await createVmBackup({destination,backend:'direct-qemu',vmId:id,name:state.profile.name,metadata:{schema:1,networks:saved},files:state.files,space,copyFile:async(source,target,entry)=>{
     if(disks.has(entry.path)){await run(qemuImg,['convert','-f','qcow2','-O','qcow2',source,target],{windowsHide:true,timeout:3600000,maxBuffer:65536});await diskInfo(qemuImg,target,run);}
     else await copyFile(source,target,constants.COPYFILE_EXCL);
    }});
   }finally{await releaseOwnedLock(path.join(dir,'running.lock'),lease.token);}
  }
  const inspected=await inspectVmBackup(data.bundle,{backend:'direct-qemu'}),manifest=inspected.manifest;
  if(Object.keys(manifest.metadata).sort().join(',')!=='networks,schema'||manifest.metadata.schema!==1)throw Error('Unsupported direct VM backup metadata');
  if(machines.some(vm=>vm.id===manifest.vmId||vm.name===manifest.name))throw Error('The original VM identity or name already exists; restore never overwrites a VM.');
  const saved=await profileState(inspected.payload,manifest.vmId);
  if(saved.profile.name!==manifest.name)throw Error('VM backup name mismatch');checkDependencies(manifest.metadata.networks,dependencies(saved,networks,vnets));
  if(saved.profile.provisioning&&machines.some(vm=>vm.provisioning?.primaryNetwork===saved.profile.provisioning.primaryNetwork&&vm.provisioning?.address===saved.profile.provisioning.address))throw Error('Another VM already uses the backed-up static guest address.');
  await capacity({storagePath:home,machines},{size:saved.disks.reduce((sum,disk)=>sum+disk.size,0),extraBytes:saved.files.filter(f=>!saved.disks.some(d=>d.path===f.path)).reduce((sum,f)=>sum+manifest.files.find(entry=>entry.path===f.path).bytes,0)});
  await restoreVmBackup({bundle:data.bundle,target:path.join(home,manifest.vmId),backend:'direct-qemu',space,validate:async(dir,record)=>{
   const state=await profileState(dir,record.vmId);checkDependencies(record.metadata.networks,dependencies(state,networks,vnets));
   for(const disk of state.disks){const info=await diskInfo(qemuImg,path.join(dir,disk.path),run);if(info['virtual-size']!==disk.size*1024**3)throw Error('Restored disk capacity mismatch');}
  }});
  return {id:manifest.vmId,name:manifest.name,restored:true};
 });
}
