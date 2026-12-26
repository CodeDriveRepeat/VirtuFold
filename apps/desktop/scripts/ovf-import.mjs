import {realpath} from 'node:fs/promises';
import path from 'node:path';

const OVF='http://schemas.dmtf.org/ovf/envelope/1';
const RASD='http://schemas.dmtf.org/wbem/wscim/1/cim-schema/2/CIM_ResourceAllocationSettingData';
const VSSD='http://schemas.dmtf.org/wbem/wscim/1/cim-schema/2/CIM_VirtualSystemSettingData';
const children=node=>Array.from(node.childNodes??[]).filter(child=>child.nodeType===1);
const descendants=(node,name,namespace=OVF)=>Array.from(node.getElementsByTagNameNS(namespace,name));
function single(node,name,namespace=OVF){const found=descendants(node,name,namespace);if(found.length!==1)throw Error('OVF requires exactly one '+name+'.');return found[0];}
function field(item,name,required=true){const values=children(item).filter(node=>node.namespaceURI===RASD&&node.localName===name);if(values.length>1||required&&values.length!==1)throw Error('Invalid OVF hardware field '+name+'.');return values[0]?.textContent.trim()??'';}
function integer(value,label,min,max){if(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)<min||Number(value)>max)throw Error('Unsupported OVF '+label+'.');return Number(value);}
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(value);

// A constrained definition reader, not a general OVF appliance executor.
export async function readOvf(text,source,parse){
 const doc=parse(text),root=doc.documentElement;
 if(root.localName!=='Envelope'||root.namespaceURI!==OVF)throw Error('Only OVF 1 envelopes are supported.');
 const allowed={
  [OVF]:new Set(['Envelope','References','File','DiskSection','Disk','Info','VirtualSystem','Name','OperatingSystemSection','Description','VirtualHardwareSection','System','Item','NetworkSection','Network']),
  [RASD]:new Set(['AllocationUnits','Address','AddressOnParent','AutomaticAllocation','Caption','Connection','Description','ElementName','HostResource','InstanceID','Parent','ResourceSubType','ResourceType','VirtualQuantity']),
  [VSSD]:new Set(['ElementName','InstanceID','VirtualSystemIdentifier','VirtualSystemType'])
 };
 const attributes={Envelope:['version'],File:['id','href','size','compression','chunkSize'],Disk:['diskId','fileRef','capacity','capacityAllocationUnits','format','populatedCapacity','parentRef'],VirtualSystem:['id'],OperatingSystemSection:['id','version'],Network:['name']};
 for(const element of [root,...Array.from(root.getElementsByTagName('*'))]){
  if(!allowed[element.namespaceURI]?.has(element.localName))throw Error('Unsupported OVF section or extension. Firmware, TPM, encryption and appliance settings require manual migration.');
  for(const attribute of Array.from(element.attributes??[])){
   if(attribute.namespaceURI==='http://www.w3.org/2000/xmlns/')continue;
   if(attribute.namespaceURI==='http://www.w3.org/XML/1998/namespace'&&attribute.localName!=='lang'||attribute.namespaceURI==='http://www.w3.org/2001/XMLSchema-instance'&&(attribute.localName!=='schemaLocation'||element!==root))throw Error('Unsupported OVF XML base or type settings.');
   if(attribute.namespaceURI&&![OVF,'http://www.w3.org/2001/XMLSchema-instance','http://www.w3.org/XML/1998/namespace'].includes(attribute.namespaceURI))throw Error('Unsupported OVF extension attributes.');
   if(attribute.namespaceURI===OVF&&!['required',...(attributes[element.localName]??[])].includes(attribute.localName)||!attribute.namespaceURI)throw Error('Unsupported OVF attribute settings.');
   if(/firmware|efi|tpm|encrypt|snapshot|checkpoint|parentRef|populatedSize/i.test(attribute.localName))throw Error('OVF firmware, TPM, encryption and checkpoint metadata are not supported.');
  }
 }
 if(root.getAttributeNS(OVF,'version')&&!/^1(?:\.0)?$/.test(root.getAttributeNS(OVF,'version')))throw Error('Only OVF 1 definitions are supported.');
 if(children(root).some(node=>!['References','DiskSection','VirtualSystem','NetworkSection'].includes(node.localName)))throw Error('Unsupported OVF appliance layout.');
 const references=single(root,'References'),fileNode=single(references,'File');
 if(descendants(root,'File').length!==1)throw Error('OVF requires exactly one local disk file.');
 const diskSection=single(root,'DiskSection'),disk=single(diskSection,'Disk');
 if(descendants(root,'Disk').length!==1)throw Error('OVF requires one standalone disk, without checkpoints.');
 const system=single(root,'VirtualSystem'),hardware=single(system,'VirtualHardwareSection');
 if(system.parentNode!==root||references.parentNode!==root||diskSection.parentNode!==root)throw Error('OVF collections and nested appliances are not supported.');
 const attribute=(node,name)=>node.getAttributeNS(OVF,name)||'';
 const diskId=attribute(disk,'diskId'),fileId=attribute(fileNode,'id');
 if(!identifier(diskId)||!identifier(fileId)||attribute(disk,'fileRef')!==fileId)throw Error('OVF disk and file references must match.');
 if(attribute(fileNode,'compression')||attribute(fileNode,'chunkSize')||attribute(disk,'parentRef'))throw Error('Compressed, chunked and checkpoint OVF disks are not supported.');
 const href=attribute(fileNode,'href');
 if(!href||href.length>1024||path.isAbsolute(href)||/[\\:%?#\x00-\x1f]/.test(href)||href.split('/').some(part=>!part||part==='.'||part==='..'))throw Error('OVF disk references must be local relative paths without traversal or URL encoding.');
 const directory=await realpath(path.dirname(source)),file=await realpath(path.resolve(directory,href));
 const relative=path.relative(directory,file);
 if(!relative||path.isAbsolute(relative)||relative.split(path.sep).includes('..'))throw Error('The OVF disk must remain inside the descriptor folder.');
 const format=({'.vdi':'vdi','.vhd':'vpc','.vhdx':'vhdx','.vmdk':'vmdk','.qcow2':'qcow2','.raw':'raw'})[path.extname(file).toLowerCase()];
 if(!format)throw Error('The OVF disk format is not supported.');
 const declared=attribute(disk,'format').toLowerCase();
 const aliases=format==='vpc'?['vpc','vhd']:[format];
 if(!declared||!aliases.some(alias=>declared===alias||declared.endsWith('/'+alias)||declared.endsWith('#'+alias)||alias==='vmdk'&&/^https?:\/\/www\.vmware\.com\/interfaces\/specifications\/vmdk\.html#(?:streamoptimized|sparse|compressed)$/.test(declared)))throw Error('OVF disk format must match the standalone image extension.');
 const items=children(hardware).filter(node=>node.namespaceURI===OVF&&node.localName==='Item');
 if(!items.length||items.length>6||descendants(hardware,'Item').length!==items.length)throw Error('Unsupported OVF hardware layout.');
 const entries=items.map(item=>({item,type:field(item,'ResourceType'),id:field(item,'InstanceID')}));
 if(entries.some(entry=>!identifier(entry.id))||new Set(entries.map(entry=>entry.id)).size!==entries.length)throw Error('OVF hardware identities must be unique.');
 if(entries.some(entry=>!['3','4','5','10','17','20'].includes(entry.type)))throw Error('OVF supports only CPU, memory, one IDE/SATA disk and optional NIC metadata.');
 const ofType=types=>entries.filter(entry=>types.includes(entry.type));
 const processors=ofType(['3']),memory=ofType(['4']),controllers=ofType(['5','20']),attachments=ofType(['17']);
 if(processors.length!==1||memory.length!==1||controllers.length!==1||attachments.length!==1||ofType(['10']).length>1)throw Error('OVF requires one CPU setting, one memory setting, one controller and one disk attachment.');
 const cpu=integer(field(processors[0].item,'VirtualQuantity'),'CPU count',1,16);
 const units=field(memory[0].item,'AllocationUnits').replace(/\s+/g,'').toLowerCase();
 const quantity=integer(field(memory[0].item,'VirtualQuantity'),'memory quantity',1,1048576);
 const ram=units==='byte*2^20'||units==='megabytes'?quantity:units==='byte*2^30'||units==='gigabytes'?quantity*1024:0;
 if(!Number.isSafeInteger(ram)||ram<512||ram>32768)throw Error('OVF memory must use supported MiB/GiB units within VM limits.');
 const diskItem=attachments[0].item,controllerItem=controllers[0].item;
 if(field(diskItem,'Parent')!==controllers[0].id||field(diskItem,'HostResource')!=='ovf:/disk/'+diskId)throw Error('OVF disk attachment must reference its single disk and controller.');
 const subtype=field(controllerItem,'ResourceSubType',false).toLowerCase();
 const controller=controllers[0].type==='5'&&['','piix3','piix4','ich6','ide'].includes(subtype)?'ide':controllers[0].type==='20'&&['ahci','sata','vmware.sata.ahci'].includes(subtype)?'sata':null;
 if(!controller)throw Error('Only supported IDE and SATA OVF controllers are imported.');
 for(const entry of entries){
  const hosts=children(entry.item).filter(node=>node.namespaceURI===RASD&&node.localName==='HostResource');
  if(entry.type!=='17'&&hosts.length)throw Error('OVF host device references are not supported.');
 }
 return {file,format,cpu,ram,controller};
}
