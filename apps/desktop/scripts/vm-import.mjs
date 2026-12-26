import {DOMParser} from '@xmldom/xmldom';
import {open,lstat,realpath,readFile} from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execute=promisify(execFile);
import {readOvf} from './ovf-import.mjs';
export function xmlDocument(text){
 if(typeof text!=='string'||Buffer.byteLength(text)>2**20||/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('XML must be under 1 MiB and contain no DTD or entity declarations.');
 return new DOMParser({onError:()=>{throw Error('Malformed XML document');}}).parseFromString(text,'application/xml');
}
const elements=(node,name)=>Array.from(node.getElementsByTagName(name));
const one=(node,name)=>{const found=elements(node,name);if(found.length!==1)throw Error('Expected one '+name+' element');return found[0];};
export async function readImport(data,binary,run=execute){
 if(data.sourceStopped!==true)throw Error('Confirm that the source VM is fully shut down before importing.');
 if(typeof data.file!=='string'||!path.isAbsolute(data.file))throw Error('Choose an absolute source path on the service host.');
 let file=await realpath(data.file),format=({'.vdi':'vdi','.vhd':'vpc','.vhdx':'vhdx','.vmdk':'vmdk','.qcow2':'qcow2','.raw':'raw'})[path.extname(file).toLowerCase()];
 let cpu=data.cpu,ram=data.ram,controller=data.controller,guestProfile=data.guestProfile;
 const source=file;
 if(path.extname(file).toLowerCase()==='.vbox'){
  const handle=await open(file,'r');let text;
  try{if(!(await handle.stat()).isFile()||(await handle.stat()).size>2**20)throw Error('Invalid or oversized .vbox file');text=await handle.readFile('utf8');}finally{await handle.close();}
  const doc=xmlDocument(text),machine=one(doc,'Machine');
  if(doc.documentElement.localName!=='VirtualBox')throw Error('Expected a VirtualBox settings document');
  if(machine.getAttribute('stateFile')||machine.getAttribute('currentSnapshot')||elements(machine,'Snapshot').length)throw Error('Saved states and VirtualBox snapshot trees must be consolidated in the source application before import.');
  if(elements(machine,'TPM').some(n=>n.getAttribute('type')!=='None'))throw Error('VirtualBox TPM state cannot be migrated. Import is blocked to protect encrypted guest data.');
  const firmware=elements(machine,'Firmware')[0];
  if(firmware&&firmware.getAttribute('type')!=='BIOS')throw Error('This first .vbox importer supports BIOS guests. EFI/NVRAM migration requires a separate conversion.');
  const attached=elements(machine,'AttachedDevice').filter(n=>n.getAttribute('type')==='HardDisk');
  if(attached.length!==1)throw Error('This .vbox importer requires exactly one attached hard disk.');
  const image=one(attached[0],'Image').getAttribute('uuid');
  const disk=elements(machine,'HardDisk').find(n=>n.getAttribute('uuid')===image);
  if(!disk||disk.getAttribute('format')!=='VDI'||elements(disk,'HardDisk').length||disk.parentNode.localName==='HardDisk')throw Error('Import requires a standalone VDI disk without differencing images.');
  const location=disk.getAttribute('location');
  if(!location||path.isAbsolute(location)||/^[a-z]:|\\/i.test(location))throw Error('Keep the VDI beside the .vbox file using a relative path.');
  file=await realpath(path.resolve(path.dirname(source),location));
  if(path.relative(path.dirname(source),file).split(path.sep).includes('..'))throw Error('The VDI must stay inside the source VM folder.');
  cpu=Number(elements(machine,'CPU')[0]?.getAttribute('count')||1);ram=Number(one(machine,'Memory').getAttribute('RAMSize'));
  const type=attached[0].parentNode.getAttribute('type');
  controller=type==='AHCI'?'sata':['PIIX3','PIIX4','ICH6'].includes(type)?'ide':null;
  if(!controller)throw Error('Only IDE and SATA source controllers are supported.');
  guestProfile='linux-bios';format='vdi';
 }
 if(path.extname(source).toLowerCase()==='.ovf'){
  const descriptor=await lstat(source);if(!descriptor.isFile()||descriptor.size>2**20)throw Error('OVF descriptor must be a regular file under 1 MiB.');
  const ovf=await readOvf(await readFile(source,'utf8'),source,xmlDocument);
  file=ovf.file;format=ovf.format;cpu=ovf.cpu;ram=ovf.ram;controller=ovf.controller;guestProfile='linux-bios';
 }
 if(!format)throw Error('Choose a .vbox, .ovf, .vdi, .vhd, .vhdx, .vmdk, .qcow2 or .raw file. OVA archives must be extracted and reviewed first.');
 const identity=await lstat(file);
 if(!identity.isFile())throw Error('Choose a regular disk image.');
 if(format==='vdi'){
  const handle=await open(file,'r'),header=Buffer.alloc(80);
  try{const {bytesRead}=await handle.read(header,0,80,0);if(bytesRead!==80||header.readUInt32LE(64)!==0xbeda107f||![1,2].includes(header.readUInt32LE(76)))throw Error('Only standalone normal or fixed VDI disks are supported.');}finally{await handle.close();}
 }
 for(const lock of [source+'.lck',file+'.lck'])if(await lstat(lock).catch(e=>{if(e.code!=='ENOENT')throw e;}))throw Error('The source has an active lock. Shut down the source VM.');
 const {stdout}=await run(binary,['info','--output=json','-f',format,file],{timeout:30000,maxBuffer:2**20,windowsHide:true});
 const info=JSON.parse(stdout);
 if(info.format!==format||info['backing-filename']||info['full-backing-filename']||info['format-specific']?.data?.['data-file']||info.encrypted||info['format-specific']?.data?.encrypt||info.snapshots?.length||info['dirty-flag']===true||info['format-specific']?.data?.corrupt===true)throw Error('Encrypted images, external data files, dirty/corrupt images and parent/checkpoint chains are not supported. Consolidate or repair a stopped copy using the source application.');
 if(format==='vmdk'){
  const extents=info['format-specific']?.data?.extents;
  if(!Array.isArray(extents)||extents.length!==1||path.resolve(path.dirname(file),extents[0].filename)!==file)throw Error('Only self-contained monolithic VMDK images are supported; consolidate split/external extents first.');
 }
 const size=Math.ceil(info['virtual-size']/2**30);
 if(!Number.isInteger(size)||size<1||size>512)throw Error('Imported disks must be between 1 and 512 GiB.');
 if(!['ide','sata','virtio'].includes(controller)||!['linux-bios','windows10-uefi'].includes(guestProfile))throw Error('Choose BIOS or UEFI and an IDE, SATA or VirtIO destination controller.');
 return {source,file,format,cpu,ram,size,controller,guestProfile,sourceSize:identity.size,sourceModified:identity.mtimeMs,sourceDevice:identity.dev,sourceInode:identity.ino};
}
export async function convertImport(candidate,destination,binary,run=execute){
 await run(binary,['convert','-f',candidate.format,'-O','qcow2',candidate.file,destination],{timeout:3600000,maxBuffer:65536,windowsHide:true});
 const after=await lstat(candidate.file);
 if(after.size!==candidate.sourceSize||after.mtimeMs!==candidate.sourceModified||after.dev!==candidate.sourceDevice||after.ino!==candidate.sourceInode)throw Error('The source disk changed during import. Keep the source VM shut down and retry.');
}
