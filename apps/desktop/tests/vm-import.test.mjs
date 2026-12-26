import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readImport,convertImport,xmlDocument} from '../scripts/vm-import.mjs';
const run=promisify(execFile);
const settings=disk=>`<VirtualBox version="1.19-linux"><Machine><MediaRegistry><HardDisks><HardDisk uuid="{disk}" location="${disk}" format="VDI"/></HardDisks></MediaRegistry><Hardware><CPU count="2"/><Memory RAMSize="2048"/><Firmware type="BIOS"/></Hardware><StorageControllers><StorageController type="AHCI"><AttachedDevice type="HardDisk"><Image uuid="{disk}"/></AttachedDevice></StorageController></StorageControllers></Machine></VirtualBox>`;
test('XML import rejects DTDs and malformed documents',()=>{
 assert.throws(()=>xmlDocument('<!DOCTYPE x><x/>'),/DTD/);
 assert.throws(()=>xmlDocument('<x><broken></x>'),/Malformed/);
});
for(const [extension,format] of [['vdi','vdi'],['vhd','vpc'],['vhdx','vhdx'],['vmdk','vmdk'],['qcow2','qcow2'],['raw','raw']])test('real '+extension+' import preserves source and disk content',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'vf-import-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const raw=path.join(dir,'raw'),file=path.join(dir,'disk.'+extension),output=path.join(dir,'copy.qcow2');
 await writeFile(raw,Buffer.from('synthetic guest disk payload'));await run('qemu-img',['convert','-f','raw','-O',format,raw,file]);
 const original=await readFile(file),data={file,sourceStopped:true,cpu:2,ram:2048,controller:'sata',guestProfile:'linux-bios'};
 const candidate=await readImport(data,'qemu-img');assert.equal(candidate.format,format);
 await convertImport(candidate,output,'qemu-img');await run('qemu-img',['compare','-f',format,'-F','qcow2',file,output]);assert.deepEqual(await readFile(file),original);
 if(extension==='vdi'){
  const vbox=path.join(dir,'guest.vbox');await writeFile(vbox,settings('disk.vdi'));
  const imported=await readImport({...data,file:vbox},'qemu-img');assert.equal(imported.cpu,2);assert.equal(imported.controller,'sata');
  for(const [text,message] of [[settings('disk.vdi').replace('<Machine>','<Machine stateFile="saved.sav">'),/Saved states/],[settings('../outside.vdi'),/ENOENT|inside/],[settings('disk.vdi').replace('<Firmware type="BIOS"/>','<Firmware type="EFI"/>'),/BIOS/],[settings('disk.vdi').replace('<CPU','<TPM type="v2_0"/><CPU'),/TPM/]]){await writeFile(vbox,text);await assert.rejects(readImport({...data,file:vbox},'qemu-img'),message);}
 }
 await assert.rejects(readImport({...data,sourceStopped:false},'qemu-img'),/shut down/);
 await mkdir(file+'.lck');await assert.rejects(readImport(data,'qemu-img'),/active lock/);
});
test('checkpoint parents and encryption are blocked before conversion',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'vf-import-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=path.join(dir,'disk.vhdx');await writeFile(file,'fixture');
 for(const extra of [{'backing-filename':'parent.vhdx'},{encrypted:true}])await assert.rejects(readImport({file,sourceStopped:true,controller:'sata',guestProfile:'linux-bios'},'fake',async()=>({stdout:JSON.stringify({format:'vhdx',...extra})})),/Encrypted images/);
});

test('a disk changed during conversion is rejected before publishing the VM',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'vf-import-race-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=path.join(dir,'disk.vhdx');await writeFile(file,'original');
 const candidate=await readImport({file,sourceStopped:true,cpu:1,ram:512,controller:'sata',guestProfile:'linux-bios'},'fake',async()=>({stdout:JSON.stringify({format:'vhdx','virtual-size':2**30})}));
 await assert.rejects(convertImport(candidate,path.join(dir,'copy'),'fake',async()=>{await writeFile(file,'changed source content');}),/changed during import/);
});
