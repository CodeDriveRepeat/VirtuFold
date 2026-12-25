// Original stopped, managed BIOS libvirt backup adapter. Unknown device state is
// rejected rather than silently omitted; host paths are never restored from XML.
import {mkdtemp,mkdir,readFile,writeFile,rename,rm,lstat,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {XMLSerializer} from '@xmldom/xmldom';
import {createHash} from 'node:crypto';
import {xmlDocument} from './vm-import.mjs';
import {createVmBackup,inspectVmBackup,restoreVmBackup} from './vm-backups.mjs';
import {requireCapacity,libvirtMachines} from './host-capacity.mjs';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const lines=text=>String(text).split('\n').map(s=>s.trim()).filter(Boolean);
const sha256=text=>createHash('sha256').update(text).digest('hex');
const exists=async file=>{try{return await lstat(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}};
const nodes=(node,name)=>Array.from(node.getElementsByTagName(name));
const one=(node,name)=>{const found=nodes(node,name);if(found.length!==1)throw Error('Expected one '+name+' in the supported libvirt backup');return found[0];};
const fields={
 domain:['type'],name:[],uuid:[],memory:['unit','dumpCore'],currentMemory:['unit'],vcpu:['placement','current'],
 os:[],type:['arch','machine'],boot:['dev'],bootmenu:['enable','timeout'],features:[],acpi:[],apic:[],cpu:['mode','check','migratable'],
 clock:['offset','adjustment','basis'],timer:['name','tickpolicy','present','track','mode'],on_poweroff:[],on_reboot:[],on_crash:[],pm:[],'suspend-to-mem':['enabled'],'suspend-to-disk':['enabled'],
 devices:[],emulator:[],disk:['type','device','snapshot'],driver:['name','type','cache','io','discard','detect_zeroes'],source:['file','network'],target:['dev','bus','type','port','chassis','port','busNr','index'],readonly:[],backingStore:[],
 interface:['type'],mac:['address'],model:['type','vram','heads','primary','name'],graphics:['type','port','autoport'],listen:['type'],video:[],input:['type','bus'],
 controller:['type','index','model','ports','vectors'],address:['type','domain','bus','slot','function','multifunction','port','controller','target','unit'],alias:['name'],serial:['type'],console:['type'],memballoon:['model','autodeflate','freePageReporting'],seclabel:['type','model','relabel'],
};
const children={domain:['name','uuid','memory','currentMemory','vcpu','os','features','cpu','clock','on_poweroff','on_reboot','on_crash','pm','devices','seclabel'],os:['type','boot','bootmenu'],features:['acpi','apic'],clock:['timer'],pm:['suspend-to-mem','suspend-to-disk'],devices:['emulator','disk','interface','graphics','video','input','controller','serial','console','memballoon'],disk:['driver','source','target','readonly','backingStore','address','alias'],interface:['mac','source','model','address','alias'],graphics:['listen'],video:['model','address','alias'],input:['address','alias'],controller:['model','target','address','alias'],serial:['target','address','alias'],console:['target','alias'],target:['model'],memballoon:['address','alias']};
function validateXml(text,{id,name,disk,iso}){
 const doc=xmlDocument(text),root=doc.documentElement;if(root.nodeName!=='domain'||root.getAttribute('type')!=='kvm')throw Error('Only managed KVM BIOS definitions are supported for backup');
 let count=0;
 function visit(node,depth=0){
  if(depth>16||++count>1024||node.namespaceURI||!Object.hasOwn(fields,node.nodeName))throw Error('Unsupported custom libvirt configuration: '+node.nodeName);
  for(const attr of Array.from(node.attributes??[]))if(!fields[node.nodeName].includes(attr.name)||attr.namespaceURI)throw Error('Unsupported libvirt attribute: '+node.nodeName+'/'+attr.name);
  for(const child of Array.from(node.childNodes??[]))if(child.nodeType===1){if(!(children[node.nodeName]??[]).includes(child.nodeName))throw Error('Unsupported libvirt device state: '+child.nodeName);visit(child,depth+1);}else if(child.nodeType!==3&&child.nodeType!==8)throw Error('Unsupported XML node in backup');
 }
 visit(root);
 if(one(doc,'uuid').textContent!==id||one(doc,'name').textContent!==name||!uuid.test(id)||!/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(name))throw Error('Libvirt backup identity mismatch');
 const cpu=Number(one(doc,'vcpu').textContent),memory=one(doc,'memory'),multiplier=({KiB:1/1024,MiB:1,GiB:1024})[memory.getAttribute('unit')||'KiB'],ram=Number(memory.textContent)*multiplier;
 if(!Number.isInteger(cpu)||cpu<1||cpu>16||!Number.isInteger(ram)||ram<512||ram>32768)throw Error('Unsupported libvirt CPU or memory profile');
 const os=one(doc,'os'),type=one(os,'type');if(type.textContent!=='hvm'||type.getAttribute('arch')!=='x86_64'||!/^(?:pc-)?q35(?:-[0-9.]+)?$/.test(type.getAttribute('machine')))throw Error('Backup requires the managed x86-64 Q35 BIOS profile');
 const disks=nodes(doc,'disk'),system=disks.filter(n=>n.getAttribute('device')==='disk'),optical=disks.filter(n=>n.getAttribute('device')==='cdrom');
 if(system.length!==1||optical.length>1||disks.length!==system.length+optical.length)throw Error('Backup supports one owned system disk and one optional owned installer only');
 for(const device of disks){
  const isSystem=device===system[0],sources=nodes(device,'source'),driver=one(device,'driver'),target=one(device,'target');
  if(device.getAttribute('type')!=='file'||driver.getAttribute('name')!=='qemu'||driver.getAttribute('type')!==(isSystem?'qcow2':'raw')||sources.length>(isSystem?1:iso?1:0)||isSystem&&sources.length!==1||sources.some(s=>s.getAttribute('file')!==(isSystem?disk:iso)||s.attributes.length!==1)||nodes(device,'backingStore').some(n=>n.attributes.length||n.childNodes.length))throw Error('Unowned, external or backing-chain libvirt storage is not supported');
  if(!['virtio','sata'].includes(target.getAttribute('bus'))||!['vda','sda','sdb'].includes(target.getAttribute('dev'))||!isSystem&&target.getAttribute('dev')!=='sda')throw Error('Unsupported libvirt disk controller');
  if(!isSystem&&!nodes(device,'readonly').length)throw Error('Installer must be read-only');
 }
 const interfaces=nodes(doc,'interface');if(interfaces.length!==1)throw Error('Backup requires exactly one managed virtual network interface');
 const nic=interfaces[0],network=one(nic,'source'),mac=one(nic,'mac').getAttribute('address');
 if(nic.getAttribute('type')!=='network'||network.attributes.length!==1||!/^[A-Za-z0-9_.-]{1,63}$/.test(network.getAttribute('network'))||one(nic,'model').getAttribute('type')!=='virtio'||! /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac)||(parseInt(mac.slice(0,2),16)&1))throw Error('Unsupported network dependency or MAC identity');
 for(const graphic of nodes(doc,'graphics'))if(graphic.getAttribute('type')!=='vnc'||one(graphic,'listen').getAttribute('type')!=='none')throw Error('Backup requires private browser VNC console configuration');
 for(const serial of [...nodes(doc,'serial'),...nodes(doc,'console')])if(serial.getAttribute('type')!=='pty')throw Error('External serial connections are not captured by backups');
 for(const label of nodes(doc,'seclabel'))if(label.getAttribute('type')!=='dynamic'||label.childNodes.length&&Array.from(label.childNodes).some(n=>n.nodeType===1))throw Error('Static security labels require a separate host migration');
 for(const emulator of nodes(doc,'emulator'))if(emulator.textContent!=='/usr/bin/qemu-system-x86_64')throw Error('Custom host emulator paths are not restored by backups');
 return {doc,cpu,ram,network:network.getAttribute('network'),system:system[0],optical:optical[0],media:Boolean(optical[0]&&nodes(optical[0],'source').length)};
}
async function inspectDisk(binary,file,run){
 const info=JSON.parse((await run(binary,['info','--output=json',file],{timeout:30000,maxBuffer:1024*1024})).stdout),specific=info['format-specific']?.data;
 if(info.format!=='qcow2'||info['backing-filename']||info['full-backing-filename']||info.encrypted||specific?.['data-file']||specific?.encrypt||!Number.isSafeInteger(info['virtual-size'])||info['virtual-size']<1024**3||info['virtual-size']>512*1024**3||info['virtual-size']%1024**3)throw Error('Libvirt backup requires a standalone unencrypted qcow2 without backing chains or external data');
 await run(binary,['check','-f','qcow2',file],{timeout:300000,maxBuffer:65536});return info['virtual-size']/1024**3;
}
async function save(file,row){const temporary=file+'.tmp';await writeFile(temporary,JSON.stringify(row),{mode:0o600});await rename(temporary,file);}
export async function libvirtBackups(action,id,data,vir,{registry,storageCheck,run=promisify(execFile),qemuImg='/usr/bin/qemu-img',capacity=requireCapacity,space}={}){
 if(!['backup-create','backup-restore'].includes(action))throw Error('Unsupported backup operation');
 if(action==='backup-create'){
  if(!uuid.test(id))throw Error('Invalid VM identity');const row=JSON.parse(await readFile(path.join(registry,id+'.json'),'utf8'));
  if(row.id!==id||row.phase&&row.phase!=='ready'||row.pendingVolume||await vir('domname',id)!==row.name||await vir('domstate',id)!=='shut off')throw Error('Back up only a fully stopped owned VM with resolved storage');
  if(lines(await vir('snapshot-list',id,'--name')).length)throw Error('Libvirt snapshot history is unsupported by portable backups and has been left unchanged.');
  const sourceXml=await vir('dumpxml',id,'--inactive'),parsed=validateXml(sourceXml,{id,name:row.name,disk:row.disk,iso:row.iso});
  const networkXml=await vir('net-dumpxml',parsed.network,'--inactive');if(typeof networkXml!=='string'||!networkXml.trim())throw Error('Original libvirt network definition is unavailable');
  for(const [ext,file] of [['.qcow2',row.disk],['.iso',row.iso]].filter(([,file])=>file))if(await vir('vol-path','virtufold-'+id+ext,'--pool','default')!==file)throw Error('Libvirt volume ownership changed');
  await storageCheck([row.disk,...(row.iso?[row.iso]:[])],id);
  if(typeof data.destination!=='string'||!path.isAbsolute(data.destination))throw Error('Choose an absolute backup destination outside VM storage');const destination=path.join(await realpath(path.dirname(data.destination)),path.basename(data.destination));
  const protectedRoots=[await realpath(registry),...await Promise.all([...new Set([row.disk,row.iso].filter(Boolean).map(file=>path.dirname(file)))].map(directory=>realpath(directory)))];if(protectedRoots.some(root=>destination===root||destination.startsWith(root+path.sep)))throw Error('Choose a backup destination outside VM storage');
  const directory=await mkdtemp(path.join(tmpdir(),'virtufold-libvirt-backup-'));
  try{
   const volumeInfo=await vir('vol-info','virtufold-'+id+'.qcow2','--pool','default','--bytes'),bytes=Number(volumeInfo.match(/^Capacity:\s+(\d+)/m)?.[1]);if(!Number.isSafeInteger(bytes)||bytes<1)throw Error('Libvirt volume size is unavailable');await capacity({storagePath:directory,machines:[]},{extraBytes:bytes});
   const files=[{path:'disk.qcow2',source:path.join(directory,'disk.qcow2')}];await vir('vol-download','virtufold-'+id+'.qcow2',files[0].source,'--pool','default');
   const size=await inspectDisk(qemuImg,files[0].source,run);
   if(row.iso){const source=path.join(directory,'installer.iso');await vir('vol-download','virtufold-'+id+'.iso',source,'--pool','default');files.push({path:'installer.iso',source});}
   one(parsed.system,'source').setAttribute('file','disk.qcow2');if(parsed.media)one(parsed.optical,'source').setAttribute('file','installer.iso');
   if(await vir('domstate',id)!=='shut off'||await vir('domname',id)!==row.name||await vir('dumpxml',id,'--inactive')!==sourceXml||await vir('net-dumpxml',parsed.network,'--inactive')!==networkXml)throw Error('VM or network configuration changed while copying; no backup was published');
   return await createVmBackup({destination,backend:'libvirt',vmId:id,name:row.name,metadata:{schema:1,size,hasInstaller:Boolean(row.iso),domainXml:new XMLSerializer().serializeToString(parsed.doc),networkXml,networkSha256:sha256(networkXml)},files,space});
  }finally{await rm(directory,{recursive:true,force:true});}
 }
 const inspected=await inspectVmBackup(data.bundle,{backend:'libvirt'}),manifest=inspected.manifest,meta=manifest.metadata;
 if(Object.keys(meta).sort().join(',')!=='domainXml,hasInstaller,networkSha256,networkXml,schema,size'||meta.schema!==1||typeof meta.hasInstaller!=='boolean'||!Number.isInteger(meta.size)||meta.size<1||meta.size>512||typeof meta.networkXml!=='string'||meta.networkSha256!==sha256(meta.networkXml))throw Error('Unsupported libvirt backup metadata');
 const parsed=validateXml(meta.domainXml,{id:manifest.vmId,name:manifest.name,disk:'disk.qcow2',iso:meta.hasInstaller?'installer.iso':null});
 const expected=['disk.qcow2',...(meta.hasInstaller?['installer.iso']:[])];if(manifest.files.length!==expected.length||manifest.files.some(entry=>!expected.includes(entry.path)))throw Error('Unexpected libvirt backup payload');
 if(await exists(path.join(registry,manifest.vmId+'.json'))||lines(await vir('list','--all','--uuid')).includes(manifest.vmId)||lines(await vir('list','--all','--name')).includes(manifest.name))throw Error('The original VM identity or name already exists; restore never overwrites it.');
 if(!lines(await vir('net-list','--name')).includes(parsed.network))throw Error('Restore requires the original active libvirt network; it is not recreated automatically.');
 if(sha256(await vir('net-dumpxml',parsed.network,'--inactive'))!==meta.networkSha256)throw Error('The libvirt network definition changed; restore requires the original network and never overwrites it.');
 const names=lines(await vir('vol-list','default','--name'));for(const ext of ['.qcow2',...(meta.hasInstaller?['.iso']:[])])if(names.includes('virtufold-'+manifest.vmId+ext))throw Error('The original VM volume name already exists; restore never overwrites storage.');
 await capacity({vir,machines:await libvirtMachines(vir)},{size:meta.size,extraBytes:manifest.files.find(entry=>entry.path==='installer.iso')?.bytes??0});
 const directory=await mkdtemp(path.join(tmpdir(),'virtufold-libvirt-restore-'));
 try{
  const restored=path.join(directory,'state');await restoreVmBackup({bundle:data.bundle,target:restored,backend:'libvirt',space,validate:async dir=>{if(await inspectDisk(qemuImg,path.join(dir,'disk.qcow2'),run)!==meta.size)throw Error('Restored disk capacity mismatch');}});
  const row={id:manifest.vmId,name:manifest.name,disk:null,iso:null,phase:'creating',pendingVolume:null,...(!meta.hasInstaller?{imported:true}:{})},record=path.join(registry,row.id+'.json');await writeFile(record,JSON.stringify(row),{flag:'wx',mode:0o600});
  async function volume(ext,file,format,bytes){
   const name='virtufold-'+row.id+ext;row.pendingVolume=name;await save(record,row);await vir('vol-create-as','default',name,String(bytes),'--format',format,'--allocation','0');const target=await vir('vol-path',name,'--pool','default');if(typeof target!=='string'||!path.isAbsolute(target))throw Error('Allocated volume identity unavailable; preserve the restore journal');row[ext==='.qcow2'?'disk':'iso']=target;row.pendingVolume=null;await save(record,row);await storageCheck([target],row.id);if(await vir('vol-path',name,'--pool','default')!==target)throw Error('Allocated volume identity changed');await vir('vol-upload',name,file,'--pool','default');return target;
  }
  const disk=await volume('.qcow2',path.join(restored,'disk.qcow2'),'qcow2',meta.size*1024**3);one(parsed.system,'source').setAttribute('file',disk);
  if(meta.hasInstaller){const iso=await volume('.iso',path.join(restored,'installer.iso'),'raw',manifest.files.find(entry=>entry.path==='installer.iso').bytes);if(parsed.media)one(parsed.optical,'source').setAttribute('file',iso);}
  if(lines(await vir('list','--all','--uuid')).includes(row.id)||lines(await vir('list','--all','--name')).includes(row.name))throw Error('Another host tool defined the VM during restore; preserve the restore journal');
  const definition=path.join(directory,'restored.xml');await writeFile(definition,new XMLSerializer().serializeToString(parsed.doc),{flag:'wx',mode:0o600});await vir('define',definition,'--validate');row.phase='ready';await save(record,row);return {id:row.id,name:row.name,restored:true};
 }catch(error){throw Error(error.message+' Any allocated libvirt volumes and ownership journal are retained for explicit recovery; the backup is unchanged.');}
 finally{await rm(directory,{recursive:true,force:true});}
}
