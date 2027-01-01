import {directExport} from './direct-export.mjs';
import {cloneStoppedVm,growStoppedVm,recoverDiskGrowth,diskGrowthJournal,lifecycleProfile} from './vm-lifecycle.mjs';
import {hostCapacity,requireCapacity,configurationAllocation} from './host-capacity.mjs';
import {cloudImage,copyCloudImage} from './cloud-images.mjs';
import {cloudConfig,provisionSeed,waitForGuest} from './cloud-provisioning.mjs';
import {readImport,convertImport} from './vm-import.mjs';
import {directSnapshots} from './snapshots.mjs';
import {directBackups} from './direct-backups.mjs';
import {rdpClientStatus} from './rdp-client.mjs';
import {nativeTpmStatus,provisionTpm,tpmArgs,removeTpm} from './tpm.mjs';
import {runtimeEnvironment} from './runtime-env.mjs';
import {windowsBridgeStatus,cachedWindowsBridgeStatus} from './windows-bridge.mjs';
import {readNics,withNicRegistry,changeNics,nicAttachments,validateNicReferences} from './nics.mjs';
import {readStorage,resolveStorage,changeStorage,diskFile} from './storage.mjs';
import {readNetworks,readVNets,changeNetwork,resolveNetworks,ensureNetwork,natSettings} from './networks.mjs';
import {openRdp,consoleDisplay,consoleInput,openExistingConsole,remoteConsoleCapability} from './console.mjs';
import {firmwareDependencies,provisionFirmware,firmwareArgs,validateRdpPort,guestRequirements,protectedFirmwareDependencies,provisionProtectedFirmware,validateWindows11} from './firmware.mjs';
import {hardwareFor,validateHardware,hardwareArgs,checkHardware,macFor} from './hardware.mjs';
// Desktop builds without libvirt use one QEMU child per persistent profile.
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {promisify} from 'node:util';
import {launchSupervisor,contact} from './session.mjs';
import {acquireOwnedLock,releaseOwnedLock,recoverOwnedLock} from './owned-lock.mjs';
import {probeAccelerators,requireAccelerator} from './accelerators.mjs';
import {mkdir,readFile,readdir,writeFile,rename,copyFile,unlink,rmdir,open,lstat,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validate} from './persistent-vms.mjs';
import {contracts,requireOperation,operationError} from './capabilities.mjs';

const home=path.join(homedir(),'VMs','VirtuFold');
const bundled=fileURLToPath(new URL('../qemu/', import.meta.url));
const system=path.join(process.env.ProgramFiles||'C:\\Program Files','qemu');
const runtime=process.env.VIRTUFOLD_QEMU_DIR || (process.platform==='win32' && !existsSync(path.join(bundled,'qemu-system-x86_64.exe')) && existsSync(path.join(system,'qemu-system-x86_64.exe'))?system:process.platform==='linux'&&!existsSync(path.join(bundled,'qemu-system-x86_64'))?'/usr/bin':bundled);
const binary=name=>path.join(runtime,name+(process.platform==='win32'?'.exe':''));
const qemu=binary('qemu-system-x86_64');
const share=process.platform==='linux'&&runtime==='/usr/bin'?'/usr/share/qemu':path.join(runtime,'share');
const firmware=existsSync(share)?['-L',share]:[];
const validId=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const modes=['Offline','Internet (NAT)'];
async function list(){
 await mkdir(home,{recursive:true,mode:0o700});
 const rows=[];
 const entries=await readdir(home);
 const ids=new Set([...entries.filter(v=>validId.test(v)),...entries.filter(v=>/^\.restore-[a-f0-9-]{36}\.json$/.test(v)).map(v=>v.slice(9,-5))]);
 for(const id of ids){
  const dir=path.join(home,id);
  try{
   if(existsSync(path.join(home,'.restore-'+id+'.json')))throw Error('Interrupted snapshot restore requires recovery');
   if(!(await lstat(dir)).isDirectory())throw Error('Expected a VM directory');
   if(existsSync(path.join(dir,diskGrowthJournal))){
    await recoverOwnedLock(path.join(dir,'running.lock'));
    const recoveryLease=await acquireOwnedLock(path.join(dir,'running.lock'));
    try{await recoverDiskGrowth({directory:dir,binary:binary('qemu-img')});}finally{await releaseOwnedLock(path.join(dir,'running.lock'),recoveryLease.token);}
   }
   const profile=JSON.parse(await readFile(path.join(dir,'machine.json'),'utf8'));
   const {name,cpu,ram,size,network,media,bytes,accelerator='tcg'}=profile;
   const hardware=validateHardware(hardwareFor(profile));
   if(profile.firmwareConfig!==undefined&&(!['windows10-uefi','windows11'].includes(profile.guestProfile)||profile.firmwareConfig.version!==1||profile.firmwareConfig.mode!=='protected-uefi'||profile.firmwareConfig.transport!=='pio'))throw Error('Unsupported persistent firmware configuration');
   if(profile.guestProfile==='windows11'){if(!profile.firmwareConfig)throw Error('Windows 11 requires protected persistent firmware');validateWindows11({...profile,hardware});}
   hardware.nics.forEach((nic,index)=>{nic.mac??=macFor(id,nic.id??index);});
   const ownedDisks=profile.ownedDisks??[];
   if(!Array.isArray(ownedDisks))throw Error('Invalid owned disk registry');
   for(const disk of ownedDisks)validateHardware({...hardware,controller:'virtio',disks:[disk],externalDisks:[]});
   if(hardware.disks.some(d=>!ownedDisks.some(old=>old.id===d.id && old.size===d.size)))throw Error('An attached disk is not owned by this VM');
   const disk=path.join(dir,'disk.qcow2'),iso=path.join(dir,'installer.iso');
   validate({name,cpu,ram,size,iso});
   if(profile.guestProfile && !contracts.direct.guestProfiles.includes(profile.guestProfile))throw Error("Unknown guest profile");
   const rdpPort=validateRdpPort(profile.rdpPort??null);
   if(profile.id!==id || typeof accelerator!=='string' || !(modes.includes(network)||/^shared:[0-9a-f-]{36}$/.test(network)) || typeof media!=='boolean' || !Number.isSafeInteger(bytes) || bytes<0)
    throw Error('Invalid VM profile');
   await recoverOwnedLock(path.join(dir,'running.lock'));
   const locked=await lstat(path.join(dir,'running.lock')).catch(error=>{
    if(error.code!=='ENOENT')throw error;
   });
   const ownership=locked ? await contact(dir,id).catch(()=>({
    state:'unknown',error:'VM ownership is unresolved. Check for a surviving QEMU process.'
   })) : {state:'shut off'};
   rows.push({id,name,cpu,ram,size,network,media,bytes,accelerator,...ownership,disk,iso,guestProfile:profile.guestProfile||'linux-bios',firmwareConfig:profile.firmwareConfig,rdpPort,hardware,hardwareConfigured:Boolean(profile.hardware),ownedDisks,provisioning:profile.provisioning,managed:true,networks:[...new Set(hardware.nics.map(n=>n.network))]});
  }catch{
   rows.push({id,name:id,state:'unknown',networks:[],error:existsSync(path.join(home,'.restore-'+id+'.json'))?'Interrupted snapshot restore. Preserve the restore journal and recovery folders for recovery.':'Cannot read VM profile. Check the VM folder and machine.json.'});
  }
 }
 return rows;
}
async function launch(row,dir){
 await requireCapacity({storagePath:home,machines:await list()},{cpu:row.cpu,ram:row.ram});
 if(row.provisioning){
  for(const name of ['cloud-init.iso','provisioning-key.json'])if(!(await lstat(path.join(dir,name))).isFile())throw Error('Restore the VM provisioning files before starting; keys are not regenerated.');
  if(row.hardware.nics.length<2||row.hardware.nics.slice(2).some(nic=>!nic.resourceId)||row.hardware.nics[0].mac!==row.provisioning.labMac||row.hardware.nics[1].mac!==row.provisioning.managementMac||row.hardware.nics[1].network!=='Internet (NAT)')throw Error('Cloud-initialized networking no longer matches its owned configuration.');
 }

 let qualifiedCodeSha256;
 if(row.hardware.tpm==='tpm-crb'&&!['windows10-uefi','windows11'].includes(row.guestProfile))throw Error('Native TPM currently requires the UEFI guest profile.');
 if(row.guestProfile==='windows11'){validateWindows11(row);const requirements=(await guestRequirements(qemu)).windows11;if(!requirements.available)throw operationError('unsupported',requirements.reason);if(!requirements.accelerators.includes(row.accelerator))throw operationError('unsupported','Windows 11 installation is not qualified for this accelerator. '+requirements.reason);validateWindows11(row,requirements.controller);qualifiedCodeSha256=requirements.firmwareCodeSha256;}
 const accelerator=await requireAccelerator(qemu,row.accelerator,firmware);
 await checkHardware(qemu,row.hardware,promisify(execFile));
 validateNicReferences(row.hardware,await readNics(home),await list(),row.id);
 const networks=resolveNetworks(row.hardware,await readNetworks(home));
 for(const [key,network] of Object.entries(networks))networks[key]=await ensureNetwork(home,network,qemu);
 const storage=resolveStorage(home,row.hardware,await readStorage(home),await list(),row.id);
 const protectedFirmware=row.firmwareConfig?.mode==='protected-uefi';
 if(protectedFirmware&&!/^[a-f0-9]{64}$/.test(row.firmwareConfig.codeSha256??''))throw operationError('unsupported','This VM uses older prototype protected firmware without a recorded code identity. Preserve its disks, variables and TPM for an explicit firmware migration; it will not be replaced automatically.');
 const browserConsole=await remoteConsoleCapability(qemu);
 const args=[...firmware,...(browserConsole.available?['-vnc','127.0.0.1:0,to=99,password=on',...await consoleInput(qemu)]:[]),...await consoleDisplay(qemu),'-name',row.name,'-accel',accelerator,...(protectedFirmware?['-cpu',accelerator==='tcg'?'max':'host']:[]),'-m',String(row.ram),'-smp',String(row.cpu),...await firmwareArgs(dir,row.guestProfile,{protectedFirmware,codeSha256:row.firmwareConfig?.codeSha256,qualifiedCodeSha256}),...await tpmArgs(dir,row.id,row.hardware,runtime,qemu),...hardwareArgs(row.hardware,row.media,row.rdpPort,networks,row.hardwareConfigured?row.id:'',storage,Boolean(row.provisioning)),...(row.provisioning?['-drive','file=cloud-init.iso,format=raw,media=cdrom,readonly=on']:[]),'-qmp','stdio'];
 await launchSupervisor(dir,row.id,qemu,args,undefined,await runtimeEnvironment(qemu));
}
export async function direct(action,id,data,probe=probeAccelerators,bridgeProbe=cachedWindowsBridgeStatus){
 if(action==='export-disk')return directExport(home,id,data,{list,qemuImg:binary('qemu-img')});
 requireOperation(contracts.direct,['inventory','network','remove-network','update-vlan','vnet','remove-vnet','subnet','remove-subnet','disk','attach','detach','remove-disk','nic','update-nic','remove-nic','attach-nic','detach-nic'].includes(action)?'host':'vm',action);
 const rows=await list();
 if(action==='backup-create'||action==='backup-restore')return directBackups(home,action,id,data,{list,qemuImg:binary('qemu-img')});
 if(action==='list')return rows;
 if(['network','remove-network','update-vlan','vnet','remove-vnet','subnet','remove-subnet'].includes(action))return withNicRegistry(home,async()=>{
  if(['remove-network','remove-subnet','update-vlan'].includes(action)&&(await readNics(home)).some(n=>n.network==='shared:'+String(data.id).replace(/^shared:/,'')))throw operationError('conflict','Detach or edit all independent NIC resources using this network first.');
  return changeNetwork(home,action,data,await list(),{bridgeAdapters:data.mode==='bridged'?(await windowsBridgeStatus(qemu)).adapters:[]});
 });
 if(['nic','update-nic','remove-nic'].includes(action))return withNicRegistry(home,async()=>changeNics(home,action,data,await list(),await readNetworks(home),config=>checkHardware(qemu,config,promisify(execFile))));
 if(['attach-nic','detach-nic'].includes(action)){
  const row=rows.find(vm=>vm.id===data.id),resource=(await readNics(home)).find(n=>n.id===data.nicId);if(!row||!resource)throw Error('Choose an existing VM and network interface resource.');
  if(row.state!=='shut off'||row.error)throw operationError('conflict','Shut down the VM before changing NIC attachments.');
  const attached=row.hardware.nics.some(n=>n.resourceId===resource.id);
  if(attached===(action==='attach-nic'))throw operationError('conflict',attached?'This NIC is already attached.':'This NIC is not attached to this VM.');
  const {id,model,network,mac}=resource;
  const nics=action==='attach-nic'?[...row.hardware.nics,{id,resourceId:id,model,network,mac}]:row.hardware.nics.filter(n=>n.resourceId!==id);
  return direct('configure',row.id,{cpu:row.cpu,ram:row.ram,rdpPort:row.rdpPort,hardware:{...row.hardware,nics}});
 }
 if(['disk','remove-disk'].includes(action))return withNicRegistry(home,async()=>changeStorage(home,binary('qemu-img'),action,data,await list()));
 if(['attach','detach'].includes(action)){
  const disk=(await readStorage(home)).find(d=>d.name===data.name);if(!disk)throw Error('Unknown independent disk');
  const row=rows.find(m=>m.id===data.id);if(!row)throw Error('Unknown VM');
  if(row.state!=='shut off'||row.error)throw operationError('conflict','Shut down the VM before changing disk attachments.');
  const externalDisks=row.hardware.externalDisks??[];
  if(action==='attach'&&externalDisks.includes(disk.id))throw operationError('conflict','The disk is already attached.');
  if(action==='detach'&&!externalDisks.includes(disk.id))throw operationError('conflict','The disk is not attached to this VM.');
  return direct('configure',row.id,{cpu:row.cpu,ram:row.ram,rdpPort:row.rdpPort,hardware:{...row.hardware,externalDisks:action==='attach'?[...externalDisks,disk.id]:externalDisks.filter(id=>id!==disk.id)}});
 }
 if(action==='inventory'){
  const bridgePromise=bridgeProbe(qemu);
  const disks=[],volumes=[];
  for(const row of rows){
    if(!row.disk)continue;
    disks.push({vm:row.name,target:'vda',kind:'disk',file:row.disk});
    volumes.push({name:row.name+'.qcow2',size:row.size*2**30,file:row.disk});
    for(const disk of row.ownedDisks){
      const file=path.join(home,row.id,'data-'+disk.id+'.qcow2');
      volumes.push({name:row.name+' data '+disk.id,size:disk.size*2**30,file});
      if(row.hardware.disks.some(d=>d.id===disk.id))disks.push({vm:row.name,target:disk.id,kind:'disk',file});
    }
    if(row.media){
      disks.push({vm:row.name,target:'cdrom',kind:'cdrom',file:row.iso});
      volumes.push({name:row.name+'.iso',size:row.bytes,file:row.iso});
    }
  }
  const storage=await readStorage(home);
  for(const disk of storage){
   const file=diskFile(home,disk.id);volumes.push({name:disk.name,file,size:disk.size*2**30,managed:true});
   for(const row of rows.filter(r=>r.hardware?.externalDisks.includes(disk.id)))disks.push({vm:row.name,target:disk.id,kind:'disk',file});
  }
  const sharedNetworks=await readNetworks(home);
  const vnets=await readVNets(home);
  const statuses=await Promise.all(sharedNetworks.map(async n=>{
   try{await recoverOwnedLock(path.join(home,'networks',n.id,'running.lock'));const status=await contact(path.join(home,'networks',n.id),n.id);return {active:status.state==='running',state:status.state==='running'?'Running':status.error||'Gateway unavailable'};}
   catch(error){return {active:false,state:error.code==='ENOENT'?'Ready on demand':'Ownership unresolved'};}
  }));
  const bridgePrerequisites=await bridgePromise;
  const networkRows=sharedNetworks.map((n,i)=>{
   const adapter=bridgePrerequisites.adapters.find(item=>item.id===n.bridgeAdapterId);
   return {id:'shared:'+n.id,name:'shared:'+n.id,label:(n.vnetId?(vnets.find(v=>v.id===n.vnetId)?.name+' / '):'')+n.name,managed:statuses[i].state!=='Ownership unresolved',...statuses[i],...(n.mode==='bridged'&&statuses[i].active&&!adapter?.available?{state:'Gateway running; external uplink unavailable'}:{}),...(n.mode==='vlan'?{vlanTags:[String(n.vlan)]}:{}),mode:n.mode==='vlan'?'Host-local access VLAN':n.mode==='bridged'?'Bridged LAN - external addressing':n.mode==='nat'?'Shared NAT / DHCP':'Shared isolated Ethernet - static guest addresses',nic:n.mode==='bridged'?(adapter?adapter.name+' → '+adapter.uplinks.join(', '):'Missing TAP adapter '+n.bridgeAdapterId):'Local switch',ranges:n.cidr?[{cidr:n.cidr,gateway:n.mode==='nat'?natSettings(n.cidr).gateway:'None (isolated)',dhcp:n.mode==='nat'?natSettings(n.cidr).dhcp+'–'+natSettings(n.cidr).dhcpEnd:'None (static addresses)'}]:[]};
  });
  const subnets=sharedNetworks.filter(n=>n.vnetId).map(n=>{
   const actual=networkRows.find(r=>r.id==='shared:'+n.id);
   return {id:n.id,vnetId:n.vnetId,name:n.name,cidr:n.cidr,networkId:actual.id,networkName:actual.label,mode:n.mode??'internal',nic:'',active:actual.active,state:actual.state,managed:actual.managed,ranges:actual.ranges};
  });
  const connectivity=modes.map(name=>({id:name,name,active:true,managed:false,mode:name==='Offline'?'Disconnected NIC':'Per-VM user-mode NAT (not a shared LAN)',nic:'',ranges:[]}));
  const networkInterfaces=(await readNics(home)).map(n=>({...n,attachments:nicAttachments(rows,n.id).map(vm=>({id:vm.id,name:vm.name,state:vm.state}))}));
  const [nativeTpm,requirements,firmwareStatus,accelerators]=await Promise.all([nativeTpmStatus(runtime,qemu),guestRequirements(qemu),firmwareDependencies(runtime),probe(qemu,firmware)]);
  const independentDisks=storage.map(disk=>({...disk,managed:true,attachments:rows.filter(vm=>vm.hardware?.externalDisks.includes(disk.id)).map(vm=>({id:vm.id,name:vm.name,state:vm.state}))}));
  return {independentDisks,capacity:await hostCapacity({storagePath:home,machines:rows}),direct:true,bridgePrerequisites,networkInterfaces,rdpClient:rdpClientStatus(),nativeTpm,guestRequirements:requirements,vnets,subnets,sharedNetworks,firmware:firmwareStatus,capabilities:{...contracts.direct,consoleMode:process.platform==='win32'?'native':'browser'},machines:rows,networks:[...networkRows,...connectivity],networkModes:[...modes,...sharedNetworks.map(n=>'shared:'+n.id)],accelerators,nics:[],volumes,disks};
 }
 if(action==='create'||action==='import'||action==='create-cloud'){
  return await withNicRegistry(home,async()=>{
  const rows=await list();
  let cloud;
  if(action==='create-cloud'){
   const selected=(await readNetworks(home)).find(n=>'shared:'+n.id===data.network);
   cloud=cloudConfig(data,selected?{...selected,networkId:data.network,managed:true}:null);
   if(rows.some(vm=>vm.provisioning?.primaryNetwork===data.network&&vm.provisioning?.address===cloud.address))throw Error('This static address already belongs to a VM.');
   data={...data,iso:path.join(home,'unused.iso'),guestProfile:'linux-bios',hardware:undefined,rdpPort:undefined};
  }
  const imported=action==='import'?await readImport(data,binary('qemu-img')):null;
  if(imported)data={...data,...imported,iso:path.join(home,'unused.iso'),network:'Offline',hardware:{version:1,controller:imported.controller,display:'VGA',bootOrder:'c',nics:[]}};
  const guestProfile=data.guestProfile||'linux-bios';
  const windows11=guestProfile==='windows11',windows=['windows10-uefi','windows11'].includes(guestProfile),secureBoot=windows11||data.secureBoot===true;
  let windows11Controller;
  if(data.secureBoot!==undefined&&typeof data.secureBoot!=='boolean')throw Error('Secure Boot must be an explicit boolean choice.');
  if(data.secureBoot&&!windows)throw operationError('unsupported','Protected firmware requires a supported UEFI guest profile.');
  if(windows11){const requirements=(await guestRequirements(qemu)).windows11;if(!requirements.available)throw operationError('unsupported',requirements.reason);if(!requirements.accelerators.includes(data.accelerator))throw operationError('unsupported','Windows 11 installation is not qualified for this accelerator. '+requirements.reason);if(data.secureBoot===false)throw Error('Windows 11 requires Secure Boot on this profile.');windows11Controller=requirements.controller;}
  if(!contracts.direct.guestProfiles.includes(guestProfile))throw operationError('unsupported','This profile requires a supported persistent TPM and Secure Boot backend. Windows 11 is not yet supported on this host backend.');
  validate({...data,guestProfile:'linux-bios'});
  if(guestProfile==='windows10-uefi' && (data.ram<2048 || data.size<32))throw Error('Windows UEFI guests require at least 2048 MiB RAM and a 32 GiB disk.');
  if(windows11)validateWindows11(data);
  await requireCapacity({storagePath:home,machines:rows},{cpu:data.cpu,ram:data.ram,size:data.size*(cloud||imported?2:1)+(data.hardware?.disks??[]).reduce((sum,disk)=>sum+disk.size,0),extraBytes:!cloud&&!imported?(await lstat(data.iso)).size:0});
  const rdpPort=validateRdpPort(data.rdpPort??null);

  const dependencies=windows?(secureBoot?await protectedFirmwareDependencies(runtime,qemu):await firmwareDependencies(runtime)):null;
  if(dependencies && !dependencies.available)throw operationError('unsupported',dependencies.reason);
  if(!modes.includes(data.network) && !(await readNetworks(home)).some(n=>'shared:'+n.id===data.network))throw operationError('unsupported','Choose a network mode explicitly.');
  if((await list()).some(r=>r.name===data.name))throw operationError('conflict','Use a unique VM name.');
  const {name,cpu,ram,size,network}=data;
  const accelerator=await requireAccelerator(qemu,data.accelerator,firmware);
  await consoleDisplay(qemu);
  if((await remoteConsoleCapability(qemu)).available)await consoleInput(qemu);
  id=randomUUID();
  const dir=path.join(home,'.creating-'+id);
  await mkdir(dir,{mode:0o700});
  let preserve=false,committed=false;
  try{
    if(dependencies){if(secureBoot)await provisionProtectedFirmware(dir,dependencies);else await provisionFirmware(dir,dependencies);}
    const hardware=validateHardware(cloud?{version:1,controller:'virtio',display:'VGA',bootOrder:'c',nics:[{id:randomUUID(),model:'virtio-net-pci',network,mac:macFor(id,'lab')},{id:randomUUID(),model:'virtio-net-pci',network:'Internet (NAT)',mac:macFor(id,'management')}]}:data.hardware??{version:1,controller:windows11?windows11Controller:windows?'sata':'virtio',display:'VGA',bootOrder:'dc',...(windows11?{tpm:'tpm-crb'}:{}),nics:[{id:randomUUID(),model:windows?'e1000e':'virtio-net-pci',network}]});
    if(hardware.externalDisks.length||hardware.nics.some(n=>n.resourceId))throw Error('Attach independent disks and NIC resources after creation while this VM is stopped.');
    if(hardware.tpm==='tpm-crb'&&!windows)throw Error('Native TPM currently requires the UEFI guest profile.');
    if(windows11)validateWindows11({...data,hardware},windows11Controller);
    if(rdpPort&&!hardware.nics.some(n=>n.network==='Internet (NAT)'))throw Error('RDP forwarding requires at least one NAT NIC.');
    validateNicReferences(hardware,await readNics(home),await list(),id);
    resolveNetworks(hardware,await readNetworks(home));
    resolveStorage(home,hardware,await readStorage(home),await list(),id);
    await checkHardware(qemu,hardware,promisify(execFile));
    const media=path.join(dir,'installer.iso');
    if(!imported&&!cloud){
    await copyFile(data.iso,media);
    const file=await open(media,'r');
    try{
     const signature=Buffer.alloc(5);await file.read(signature,0,5,32769);
     if(signature.toString()!=='CD001')throw Error('Expected ISO 9660 media');
    }finally{await file.close()}
    }
    const bytes=imported||cloud?0:(await lstat(media)).size;
    let provisioning;
    if(cloud){const image=await cloudImage(path.join(home,'.images'),data,binary('qemu-img'));await copyCloudImage(image,path.join(dir,'disk.qcow2'),size,binary('qemu-img'));provisioning=await provisionSeed(dir,id,cloud,{labMac:hardware.nics[0].mac,managementMac:hardware.nics[1].mac});}
    else if(imported)await convertImport(imported,path.join(dir,'disk.qcow2'),binary('qemu-img'));
    else await promisify(execFile)(binary('qemu-img'),['create','-f','qcow2','disk.qcow2',size+'G'],{cwd:dir,windowsHide:true});
    await writeFile(path.join(dir,'machine.json'),JSON.stringify({id,name,cpu,ram,size,network,ownedDisks:hardware.disks,accelerator,bytes,media:!imported&&!cloud,guestProfile,...(provisioning?{provisioning}:{}),...(secureBoot?{firmwareConfig:{version:1,mode:'protected-uefi',transport:'pio',codeSha256:dependencies.codeSha256}}:{}),hardware,rdpPort}));
    for(const disk of hardware.disks)await promisify(execFile)(binary('qemu-img'),['create','-f','qcow2','data-'+disk.id+'.qcow2',disk.size+'G'],{cwd:dir,windowsHide:true});
    if(hardware.tpm==='tpm-crb'){
     preserve=true;
     try{await provisionTpm(dir,id,await nativeTpmStatus(runtime,qemu));}
     catch(error){await rename(dir,path.join(home,id));committed=true;throw Error(`VM ${name} (${id}) was created and retained, but TPM provisioning failed: ${error.message} Restore its state or remove this stopped VM explicitly; it will not be regenerated.`);}
    }
    await rename(dir,path.join(home,id));
    committed=true;
    return {id};
  }catch(error){if(!committed&&!preserve)await removeFiles(dir);if(preserve&&!committed)throw Error('Provisioning files retained at '+dir+'. '+error.message);throw error;}
  });
 }
 const row=rows.find(v=>v.id===id);
 if(!row)throw Error('Unknown machine');
 const dir=path.join(home,id);
 if(row.error)throw operationError('conflict',row.error);
 if(action==='clone'||action==='resize')return withNicRegistry(home,async()=>{
  const current=(await list()).find(vm=>vm.id===id);lifecycleProfile(current,{clone:action==='clone',generalized:data.generalized});
  const lease=await acquireOwnedLock(path.join(dir,'running.lock'));
  try{
   const machines=await list();
   // The lease makes the selected row appear owned/busy; capacity uses its verified stopped profile.
   const capacityRows=machines.map(vm=>vm.id===id?current:vm);
   if(action==='clone'){
    validate({...current,name:data.name,guestProfile:'linux-bios'});
    if(current.name===data.name||machines.some(vm=>vm.name===data.name))throw operationError('conflict','Use a unique VM name.');
    await requireCapacity({storagePath:home,machines:capacityRows},{cpu:current.cpu,ram:current.ram,size:current.size});
    return cloneStoppedVm({home,row:current,name:data.name,generalized:data.generalized,binary:binary('qemu-img')});
   }
   if(!Number.isInteger(data.size)||data.size<=current.size||data.size>512)throw Error('Choose a larger whole-GiB system disk capacity.');
   // A full independent staging image coexists with the original until commit.
   await requireCapacity({storagePath:home,machines:capacityRows},{size:data.size});
   return growStoppedVm({directory:dir,row:current,size:data.size,binary:binary('qemu-img')});
  }finally{await releaseOwnedLock(path.join(dir,'running.lock'),lease.token);}
 });
 if(action==='cloud-ready'){
  if(!row.provisioning)throw operationError('unsupported','This VM was not provisioned with cloud-init.');
  return waitForGuest({directory:dir,id,provisioning:row.provisioning,check:async()=>{const found=(await list()).find(vm=>vm.id===id);if(!found||found.error)throw Error('VM ownership is unresolved');return found;},endpoint:async current=>({host:'127.0.0.1',port:current.sshPort}),timeout:data.timeoutSeconds,httpUrl:data.httpUrl,httpContains:data.httpContains,signal:data.signal});
 }
 if(action==='snapshots')return directSnapshots(home,row,action,data,rows);
 if(action.startsWith('snapshot-'))return withNicRegistry(home,async()=>{
  const machines=await list(),current=machines.find(vm=>vm.id===id);if(!current)throw Error('Unknown machine');
  return directSnapshots(home,current,action,data,machines);
 });
 if(row.state!=='shut off'){
   if(row.state!=='running'||!['shutdown','reboot','console','rdp','remote-console'].includes(action))throw operationError('conflict','Shut down the VM first');
   if(action==='remote-console')return contact(dir,id,'remote-console',row.generation);
   if(action==='console'&&process.platform!=='win32'){await contact(dir,id,'remote-console',row.generation);return {accepted:true,browserConsole:true};}
   if(action==='rdp'){
    if(!row.rdpPort)throw operationError('unsupported','Configure a local RDP forwarding port while the VM is shut down. Enhanced sessions require Windows Remote Desktop enabled in the guest.');
    await openRdp(row.rdpPort);
   }else {
    try{await contact(dir,id,action,row.generation);}
    catch(error){if(action==='console'&&error.outcome==='unsupported'&&process.platform==='win32')await openExistingConsole(id);else throw error;}
   }
 }else if(action==='start')await withNicRegistry(home,async()=>{const current=(await list()).find(vm=>vm.id===id);if(!current||current.state!=='shut off'||current.error)throw operationError('conflict','VM is busy or ownership is unresolved.');await launch(current,dir);});
 else if(action==='configure'||action==='mount'||action==='eject'||action==='remove'){
   const lock=path.join(dir,'running.lock');
   const lease=await acquireOwnedLock(lock);
   try{
    if(action==='remove')await removeFiles(dir,false);
    else{
   const profile=JSON.parse(await readFile(path.join(dir,'machine.json'),'utf8'));
   if(action==='mount'){
    return await withNicRegistry(home,async()=>{
    validate({...row,iso:data.iso,guestProfile:'linux-bios'});
    await requireCapacity({storagePath:home,machines:(await list()).map(vm=>vm.id===id?{...row,...profile,state:'shut off',error:undefined}:vm)},{extraBytes:(await lstat(data.iso)).size});
    const staging=path.join(dir,'installer.new.iso');
    try {
     await copyFile(data.iso,staging);
     const file=await open(staging,'r');
     let bytes;
     try {bytes=(await file.stat()).size;const signature=Buffer.alloc(5);await file.read(signature,0,5,32769);if(signature.toString()!=='CD001')throw Error('Expected ISO 9660 media');}finally{await file.close();}
     await rename(staging,path.join(dir,'installer.iso'));
     await writeFile(path.join(dir,'machine.tmp'),JSON.stringify({...profile,media:true,bytes}));
     await rename(path.join(dir,'machine.tmp'),path.join(dir,'machine.json'));
    }finally{await unlink(staging).catch(error=>{if(error.code!=='ENOENT')throw error;});}
    return {accepted:true};
    });
   }
   let updated={...profile,media:false};
   if(action==='configure'){
    return await withNicRegistry(home,async()=>{
    validate({...row,cpu:data.cpu,ram:data.ram,iso:row.iso,guestProfile:'linux-bios'});
    const nics=Array.isArray(data.hardware?.nics)?data.hardware.nics.map(nic=>({...nic,resourceId:nic.resourceId??row.hardware.nics.find(old=>old.id!==undefined&&old.id===nic.id)?.resourceId})):data.hardware?.nics;
    const hardware=validateHardware({...data.hardware,nics,tpm:data.hardware?.tpm??row.hardware.tpm});
    validateNicReferences(hardware,await readNics(home),await list(),id);
    if(hardware.tpm==='tpm-crb'&&!['windows10-uefi','windows11'].includes(row.guestProfile))throw Error('Native TPM currently requires the UEFI guest profile.');
    if(row.guestProfile==='windows11'){
     const requirements=(await guestRequirements(qemu)).windows11;
     validateWindows11({...row,cpu:data.cpu,ram:data.ram,hardware},requirements.available?requirements.controller:undefined);
     if(!requirements.available&&hardware.controller!==row.hardware.controller)throw operationError('unsupported','Retain the existing Windows 11 controller until the selected runtime has matching installation acceptance. '+requirements.reason);
    }
    resolveNetworks(hardware,await readNetworks(home));
    resolveStorage(home,hardware,await readStorage(home),await list(),id);
    await checkHardware(qemu,hardware,promisify(execFile));
    const rdpPort=validateRdpPort(data.rdpPort??null);
    if(row.guestProfile==='windows10-uefi' && data.ram<2048)throw Error('Windows UEFI guests require at least 2048 MiB RAM.');
    if(rdpPort && !hardware.nics.some(n=>n.network==='Internet (NAT)'))throw Error('RDP forwarding requires at least one NAT NIC.');
    const ownedDisks=profile.ownedDisks??[];
    for(const disk of hardware.disks){
     const previous=ownedDisks.find(d=>d.id===disk.id);
     if(previous && previous.size!==disk.size)throw Error('Existing disks cannot be resized here; detach and retain the disk or create a new disk.');
    }
    const allocation=configurationAllocation(row,data.cpu,data.ram,hardware.disks);
    if(Object.values(allocation).some(amount=>amount>0))await requireCapacity({storagePath:home,machines:(await list()).map(vm=>vm.id===id?row:vm)},allocation);
    const created=[];
    try {
     for(const disk of hardware.disks.filter(d=>!ownedDisks.some(old=>old.id===d.id))){
      const file='data-'+disk.id+'.qcow2';
      // Exclusive reservation prevents qemu-img from truncating an existing file.
      const reserved=await open(path.join(dir,file),'wx');await reserved.close();created.push(file);
      await promisify(execFile)(binary('qemu-img'),['create','-f','qcow2',file,disk.size+'G'],{cwd:dir,windowsHide:true});
     }
     if(hardware.tpm==='tpm-crb')await provisionTpm(dir,row.id,await nativeTpmStatus(runtime,qemu));
     updated={...profile,cpu:data.cpu,ram:data.ram,hardware,rdpPort,ownedDisks:[...ownedDisks,...hardware.disks.filter(d=>!ownedDisks.some(old=>old.id===d.id))]};
     await writeFile(path.join(dir,'machine.tmp'),JSON.stringify(updated));
     await rename(path.join(dir,'machine.tmp'),path.join(dir,'machine.json'));
    }catch(error){for(const file of created)await unlink(path.join(dir,file));throw error;}
    return {accepted:true};
    });
   }
   await writeFile(path.join(dir,'machine.tmp'),JSON.stringify(updated));
   await rename(path.join(dir,'machine.tmp'),path.join(dir,'machine.json'));
    }
   }finally{await releaseOwnedLock(lock,lease.token)}
   if(action==='remove')await rmdir(dir);
 }
 else throw Error('Unsupported VM action');
 return {accepted:true};
}
async function removeFiles(dir,removeDir=true){
 const profile=await readFile(path.join(dir,'machine.json'),'utf8').then(JSON.parse).catch(error=>{if(error.code!=='ENOENT')throw error;return {};});
 if(profile.id&&!validId.test(profile.id))throw Error('Invalid VM identity; snapshot deletion blocked');
 if(profile.id)await rm(path.join(home,'snapshots',profile.id),{recursive:true,force:true});
 await removeTpm(dir,profile.id);
 for(const disk of profile.ownedDisks??[]){
  if(!validId.test(disk.id))throw Error('Invalid owned disk identity; removal blocked');
  await unlink(path.join(dir,'data-'+disk.id+'.qcow2')).catch(error=>{if(error.code!=='ENOENT')throw error;});
 }

 for(const name of ['disk.qcow2','installer.iso','cloud-init.iso','provisioning-key.json','machine.json','machine.tmp','installer.new.iso','uefi-code.fd','uefi-vars.fd','uefi-vars.json']){
   try{await unlink(path.join(dir,name))}catch(error){if(error.code!=='ENOENT')throw error}
 }
 if(removeDir)await rmdir(dir);
}
