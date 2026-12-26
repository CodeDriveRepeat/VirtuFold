import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,mkdir,symlink,rename,utimes,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {readOvf} from '../scripts/ovf-import.mjs';
import {xmlDocument,readImport,convertImport} from '../scripts/vm-import.mjs';

const envelope=({href='disk.qcow2',format='qcow2',controller='20',subtype='AHCI'}={})=>`<Envelope xmlns="http://schemas.dmtf.org/ovf/envelope/1" xmlns:ovf="http://schemas.dmtf.org/ovf/envelope/1" xmlns:rasd="http://schemas.dmtf.org/wbem/wscim/1/cim-schema/2/CIM_ResourceAllocationSettingData"><References><File ovf:id="file1" ovf:href="${href}"/></References><DiskSection><Disk ovf:diskId="disk1" ovf:fileRef="file1" ovf:format="${format}" ovf:capacity="1073741824"/></DiskSection><VirtualSystem ovf:id="guest"><VirtualHardwareSection><Item><rasd:InstanceID>1</rasd:InstanceID><rasd:ResourceType>3</rasd:ResourceType><rasd:VirtualQuantity>2</rasd:VirtualQuantity></Item><Item><rasd:InstanceID>2</rasd:InstanceID><rasd:ResourceType>4</rasd:ResourceType><rasd:VirtualQuantity>2048</rasd:VirtualQuantity><rasd:AllocationUnits>byte * 2^20</rasd:AllocationUnits></Item><Item><rasd:InstanceID>3</rasd:InstanceID><rasd:ResourceType>${controller}</rasd:ResourceType><rasd:ResourceSubType>${subtype}</rasd:ResourceSubType></Item><Item><rasd:InstanceID>4</rasd:InstanceID><rasd:ResourceType>17</rasd:ResourceType><rasd:Parent>3</rasd:Parent><rasd:HostResource>ovf:/disk/disk1</rasd:HostResource></Item></VirtualHardwareSection></VirtualSystem></Envelope>`;
async function folder(t){const dir=await mkdtemp(path.join(tmpdir(),'vf-ovf-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}
const info=format=>async()=>({stdout:JSON.stringify({format,'virtual-size':2**30})});

test('OVF1 copies single BIOS SATA/IDE settings and standalone qcow2/raw are accepted',async t=>{
 const dir=await folder(t),source=path.join(dir,'guest.ovf');
 for(const [extension,controller,subtype]of [['qcow2','20','AHCI'],['raw','5','PIIX4']]){
  const file=path.join(dir,'disk.'+extension);await writeFile(file,'fixture disk');
  const xml=envelope({href:'disk.'+extension,format:extension,controller,subtype});await writeFile(source,xml);
  const ovf=await readOvf(xml,source,xmlDocument);assert.deepEqual(ovf,{file:await realpath(file),format:extension,cpu:2,ram:2048,controller:controller==='20'?'sata':'ide'});
  const candidate=await readImport({file:source,sourceStopped:true},'fixture',info(extension));
  assert.equal(candidate.cpu,2);assert.equal(candidate.guestProfile,'linux-bios');
  const standalone=await readImport({file,sourceStopped:true,cpu:1,ram:512,controller:'sata',guestProfile:'linux-bios'},'fixture',info(extension));
  assert.equal(standalone.format,extension);assert.ok(Number.isInteger(standalone.sourceInode));
 }
});

test('OVF references cannot escape the local descriptor folder or use URLs, encoded paths or symlinks outside',async t=>{
 const dir=await folder(t),source=path.join(dir,'guest.ovf');
 for(const href of ['../outside.qcow2','/tmp/outside.qcow2','https://host/disk.qcow2','C:/disk.qcow2','\\\\server\\disk.qcow2','%2e%2e/disk.qcow2','disk.qcow2?key=token','disk.qcow2#part','./disk.qcow2','nested/../disk.qcow2'])await assert.rejects(readOvf(envelope({href}),source,xmlDocument),/local relative/);
 const outside=path.join(dir,'outside');await writeFile(outside,'outside');await writeFile(path.join(dir,'disk.qcow2'),'disk');
 const nested=path.join(dir,'nested');const {mkdir}=await import('node:fs/promises');await mkdir(nested);await symlink(outside,path.join(nested,'disk.qcow2'));
 await assert.rejects(readOvf(envelope(),path.join(nested,'guest.ovf'),xmlDocument),/inside/);
});

test('OVF security state, collections, external device refs and unsupported hardware/settings are refused',async t=>{
 const dir=await folder(t),source=path.join(dir,'guest.ovf');await writeFile(path.join(dir,'disk.qcow2'),'fixture');
 const xml=envelope();
 const unsafe=[
  '<!DOCTYPE Envelope [<!ENTITY x "unsafe">]>'+xml,
  xml.replace('/ovf/envelope/1','/ovf/envelope/2'),
  xml.replace('<VirtualSystem ovf:id="guest">','<VirtualSystem ovf:id="guest" ovf:firmware="efi">'),
  xml.replace('<VirtualHardwareSection>','<Config xmlns="urn:vmware" key="firmware" value="efi"/><VirtualHardwareSection>'),
  xml.replace('ovf:fileRef="file1"','ovf:fileRef="other"'),
  xml.replace('ovf:capacity="1073741824"','ovf:capacity="1073741824" ovf:parentRef="parent"'),
  xml.replace('ovf:href="disk.qcow2"','ovf:href="disk.qcow2" ovf:compression="gzip"'),
  xml.replace('<rasd:ResourceType>20','<rasd:ResourceType>6'),
  xml.replace('<rasd:Parent>3','<rasd:Parent>missing'),
  xml.replace('ovf:/disk/disk1','https://host/disk1'),
  xml.replace('byte * 2^20','unsupported units'),
  xml.replace('<rasd:VirtualQuantity>2</','<rasd:VirtualQuantity>999</'),
  xml.replace('</DiskSection>','<Disk ovf:diskId="other"/></DiskSection>'),
  xml.replace('</Envelope>','<VirtualSystem ovf:id="second"/></Envelope>'),
  xml.replace('<rasd:ResourceSubType>AHCI','<rasd:ResourceSubType>NVMe')
 ];
 for(const text of unsafe)await assert.rejects(readOvf(text,source,xmlDocument));
});

test('qcow2 import refuses external data, encryption, snapshots and dirty/corrupt metadata before conversion',async t=>{
 const dir=await folder(t),file=path.join(dir,'disk.qcow2');await writeFile(file,'fixture');
 for(const extra of [{'backing-filename':'parent'}, {'format-specific':{data:{'data-file':'external'}}},{encrypted:true},{snapshots:[{id:'one'}]},{'dirty-flag':true},{'format-specific':{data:{corrupt:true}}}])await assert.rejects(readImport({file,sourceStopped:true,controller:'sata',guestProfile:'linux-bios'},'fixture',async()=>({stdout:JSON.stringify({format:'qcow2','virtual-size':2**30,...extra})})),/not supported/);
});

test('inode replacement during conversion is refused even when disk size and mtime match',async t=>{
 const dir=await folder(t),file=path.join(dir,'disk.raw'),replacement=path.join(dir,'replacement');
 const time=new Date('2026-01-01T00:00:00Z');await writeFile(file,'same size');await writeFile(replacement,'new bytes');await utimes(file,time,time);await utimes(replacement,time,time);
 const candidate=await readImport({file,sourceStopped:true,controller:'sata',guestProfile:'linux-bios'},'fixture',info('raw'));
 await assert.rejects(convertImport(candidate,path.join(dir,'output'),'fixture',async()=>{await rename(replacement,file);}),/changed during import/);
});

// Windows temp directories can have short aliases; canonicalize both sides of
// containment without permitting a disk link to escape the descriptor folder.
test('OVF accepts a descriptor folder alias while preserving disk containment',async t=>{
 const directory=await folder(t),original=path.join(directory,'original'),alias=path.join(directory,'alias');await mkdir(original);await writeFile(path.join(original,'disk.qcow2'),'disk');
 await symlink(original,alias,process.platform==='win32'?'junction':'dir');
 const result=await readOvf(envelope(),path.join(alias,'guest.ovf'),xmlDocument);assert.equal(result.file,await realpath(path.join(original,'disk.qcow2')));
 const outside=path.join(directory,'outside');await mkdir(outside);await writeFile(path.join(outside,'disk.qcow2'),'foreign');
 await symlink(outside,path.join(original,'nested'),process.platform==='win32'?'junction':'dir');
 await assert.rejects(readOvf(envelope({href:'nested/disk.qcow2'}),path.join(alias,'guest.ovf'),xmlDocument),/inside/);
});
