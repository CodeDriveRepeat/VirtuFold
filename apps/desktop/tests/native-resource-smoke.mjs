// Real qemu-img and profile lifecycle checks in an isolated home, never user VM storage.
import assert from 'node:assert/strict';
import os from 'node:os';
import {syncBuiltinESMExports} from 'node:module';
import {mkdir,writeFile,readFile,access} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
const root=path.resolve('test-evidence','resources-'+randomUUID());await mkdir(root,{recursive:true});
const originalHome=os.homedir;os.homedir=()=>root;syncBuiltinESMExports();
try{
 const {direct}=await import('../scripts/direct.mjs');
 const iso=path.join(root,'fixture.iso'),bytes=Buffer.alloc(65536);bytes.write('CD001',32769);await writeFile(iso,bytes);
 await direct('vnet',null,{name:'Lab',cidr:'10.40.0.0/16'});
 const vnet=(await direct('inventory')).vnets[0];
 await direct('subnet',null,{name:'Workstations',vnetId:vnet.id,cidr:'10.40.1.0/24',mode:'internal'});
 const subnet=(await direct('inventory')).subnets[0];
 const protectedFirmware=process.env.VIRTUFOLD_RESOURCE_SECURE==='1';
 const atCreate=process.env.VIRTUFOLD_RESOURCE_CREATE_HARDWARE==='1';
 const createdDisk={id:randomUUID(),size:1};
 const createdHardware={version:1,controller:'nvme',display:'VGA',bootOrder:'cd',tpm:process.env.VIRTUFOLD_RESOURCE_TPM==='1'?'tpm-crb':'none',nics:[{id:randomUUID(),model:'e1000e',network:subnet.networkId},{id:randomUUID(),model:'rtl8139',network:'Offline'}],disks:[createdDisk]};
 const {id}=await direct('create',null,{name:'ResourceSmoke',guestProfile:'windows10-uefi',secureBoot:protectedFirmware,iso,cpu:2,ram:4096,size:32,network:subnet.networkId,accelerator:'tcg',...(atCreate?{hardware:createdHardware}:{})});
 if(atCreate){const row=(await direct('list'))[0];assert.equal(row.hardware.controller,'nvme');assert.equal(row.hardware.bootOrder,'cd');assert.equal(row.hardware.nics.length,2);assert.deepEqual(row.ownedDisks,[createdDisk]);await access(path.join(root,'VMs','VirtuFold',id,'data-'+createdDisk.id+'.qcow2'));if(createdHardware.tpm==='tpm-crb')assert.equal((await readFile(path.join(root,'VMs','VirtuFold',id,'NVChip'))).length,16384);}

 const nic=await direct('nic',null,{name:'IndependentNic',model:'e1000e',network:subnet.networkId});
 await direct('attach-nic',null,{id,nicId:nic.id});
 await assert.rejects(direct('remove-nic',null,{nicId:nic.id}),/Detach/);
 const manifest=path.join(root,'VMs','VirtuFold',id,'machine.json');
 const before=JSON.parse(await readFile(manifest,'utf8'));before.extraMetadata='preserve';await writeFile(manifest,JSON.stringify(before));
 const legacyHardware=structuredClone(before.hardware);for(const entry of legacyHardware.nics)delete entry.resourceId;
 await direct('configure',id,{cpu:before.cpu,ram:before.ram,hardware:legacyHardware});
 assert.equal((await direct('list'))[0].hardware.nics.find(entry=>entry.id===nic.id).resourceId,nic.id);
 const varsFile=path.join(path.dirname(manifest),protectedFirmware?'uefi-vars.json':'uefi-vars.fd'),initialVariables=await readFile(varsFile);
 if(protectedFirmware){assert.equal(before.firmwareConfig.mode,'protected-uefi');assert.equal(before.firmwareConfig.transport,'pio');assert.match(before.firmwareConfig.codeSha256,/^[a-f0-9]{64}$/);}
 let row=(await direct('list'))[0];
 let tpmFile;
 if(process.env.VIRTUFOLD_RESOURCE_TPM==='1'){
  const inventory=await direct('inventory');assert.equal(inventory.nativeTpm.available,true,inventory.nativeTpm.reason);
  await direct('configure',id,{cpu:row.cpu,ram:row.ram,hardware:{...row.hardware,tpm:'tpm-crb'}});
  tpmFile=path.join(path.dirname(manifest),'NVChip');const state=await readFile(tpmFile);assert.equal(state.length,16384);
  row=(await direct('list'))[0];assert.equal(row.hardware.tpm,'tpm-crb');
  // Older callers omitting the field must not disable a configured TPM.
  const omitted={...row.hardware};delete omitted.tpm;
  await direct('configure',id,{cpu:row.cpu,ram:row.ram,hardware:omitted});assert.equal((await direct('list'))[0].hardware.tpm,'tpm-crb');
  await direct('configure',id,{cpu:row.cpu,ram:row.ram,hardware:{...row.hardware,tpm:'none'}});assert.deepEqual(await readFile(tpmFile),state);
  await direct('configure',id,{cpu:row.cpu,ram:row.ram,hardware:{...row.hardware,tpm:'tpm-crb'}});assert.deepEqual(await readFile(tpmFile),state);
  row=(await direct('list'))[0];
 }
 const owned={id:randomUUID(),size:1};
 await direct('configure',id,{cpu:4,ram:4096,rdpPort:null,hardware:{...row.hardware,disks:[owned]}});
 assert.equal(JSON.parse(await readFile(manifest,'utf8')).extraMetadata,'preserve');
 const disk=await direct('disk',null,{size:1});await direct('attach',null,{name:disk.name,id});
 row=(await direct('list'))[0];assert.ok(row.hardware.externalDisks.includes(disk.id));assert.equal(row.cpu,4);
 await assert.rejects(direct('remove-disk',null,{name:disk.name}),/Detach/);
 await assert.rejects(direct('remove-subnet',null,{id:subnet.id}),/Detach/);
 await direct('eject',id);assert.equal((await direct('list'))[0].media,false);
 await direct('mount',id,{iso});assert.equal((await direct('list'))[0].media,true);
 assert.deepEqual(await readFile(varsFile),initialVariables);
 await direct('remove',id);assert.deepEqual(await direct('list'),[]);
 await assert.rejects(access(varsFile));
 if(tpmFile)await assert.rejects(access(tpmFile));
 const inventory=await direct('inventory'),retained=inventory.volumes.find(v=>v.name===disk.name);assert.ok(retained);await access(retained.file);
 assert.equal(inventory.networkInterfaces.find(row=>row.id===nic.id).attachments.length,0);
 await assert.rejects(direct('remove-subnet',null,{id:subnet.id}),/independent NIC/);
 const edited=await direct('update-nic',null,{nicId:nic.id,name:'RetainedNic',model:'rtl8139',network:'Offline'});assert.equal(edited.mac,nic.mac);
 await direct('remove-nic',null,{nicId:nic.id});
 await direct('remove-disk',null,{name:disk.name});await assert.rejects(access(retained.file));
 await direct('remove-subnet',null,{id:subnet.id});await direct('remove-vnet',null,{id:vnet.id});
 console.log(JSON.stringify({root,uefiProfileCreated:true,hardwarePersistedAtCreate:atCreate,protectedFirmware,firmwareVariablesPreserved:true,independentDiskSurvivedVmRemoval:true,profileMetadataPreserved:true,networkAndMediaLifecycle:true,...(tpmFile?{nativeTpmProvisionRetainReenableRemove:true}:{})},null,2));
}finally{os.homedir=originalHome;syncBuiltinESMExports();}
