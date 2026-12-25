import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,copyFile,lstat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {libvirtBackups} from '../scripts/libvirt-backups.mjs';
import {persistentVMs} from '../scripts/persistent-vms.mjs';
import {inspectVmBackup} from '../scripts/vm-backups.mjs';
const id='12345678-1234-4321-8765-123456789abc';
async function fixture(t){
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-libvirt-backups-'));t.after(()=>rm(root,{recursive:true,force:true}));const registry=path.join(root,'registry'),pool=path.join(root,'pool');await mkdir(registry);await mkdir(pool);
 const row={id,name:'OwnedLinux',disk:path.join(pool,'virtufold-'+id+'.qcow2'),iso:path.join(pool,'virtufold-'+id+'.iso'),phase:'ready',pendingVolume:null};await writeFile(path.join(registry,id+'.json'),JSON.stringify(row));await writeFile(row.disk,'original system disk');await writeFile(row.iso,'original retained installer');
 let xml=`<domain type='kvm'><name>${row.name}</name><uuid>${id}</uuid><memory unit='MiB'>1024</memory><vcpu>1</vcpu><os><type arch='x86_64' machine='q35'>hvm</type><boot dev='hd'/><boot dev='cdrom'/></os><features><acpi/><apic/></features><cpu mode='host-passthrough'/><devices><emulator>/usr/bin/qemu-system-x86_64</emulator><disk type='file' device='disk'><driver name='qemu' type='qcow2'/><source file='${row.disk}'/><target dev='vda' bus='virtio'/></disk><disk type='file' device='cdrom'><driver name='qemu' type='raw'/><source file='${row.iso}'/><target dev='sda' bus='sata'/><readonly/></disk><interface type='network'><mac address='52:54:00:12:34:56'/><source network='default'/><model type='virtio'/></interface><graphics type='vnc'><listen type='none'/></graphics><serial type='pty'/></devices></domain>`;
 let present=true,state='shut off',snapshots='',failure='',networkXml='<network><name>default</name><uuid>22345678-1234-4321-8765-123456789abc</uuid><ip address="192.168.122.1"/></network>';const volumes=new Map([['virtufold-'+id+'.qcow2',row.disk],['virtufold-'+id+'.iso',row.iso]]),calls=[];
 const vir=async(cmd,...args)=>{
  calls.push([cmd,...args]);if(cmd==='domname')return row.name;if(cmd==='domstate')return state;if(cmd==='dumpxml')return xml;if(cmd==='snapshot-list')return snapshots;
  if(cmd==='list')return present?(args.includes('--name')?row.name:id):'';if(cmd==='net-list')return 'default';if(cmd==='net-dumpxml')return networkXml;if(cmd==='vol-list')return [...volumes.keys()].join('\n');if(cmd==='vol-info')return 'Capacity: 1073741824\nAllocation: 4096';if(cmd==='vol-path')return volumes.get(args[0]);
  if(cmd==='vol-download'){await copyFile(volumes.get(args[0]),args[1]);return '';}
  if(cmd==='vol-create-as'){const file=path.join(pool,args[1]);volumes.set(args[1],file);await writeFile(file,'');if(failure==='allocate')throw Error('Lost allocation reply');return '';}
  if(cmd==='vol-upload'){if(failure==='upload')throw Error('Upload interrupted');await copyFile(args[1],volumes.get(args[0]));return '';}
  if(cmd==='define'){xml=await readFile(args[0],'utf8');present=true;return '';}
  throw Error('Unexpected vir command: '+cmd);
 };
 const options={registry,storageCheck:async()=>{},capacity:async()=>{},space:async()=>({bavail:1024n**4n,bsize:4096n}),run:async(binary,args)=>({stdout:args[0]==='info'?JSON.stringify({format:'qcow2','virtual-size':1024**3}):''})};
 return {root,registry,row,options,vir,calls,volumes,bundle:path.join(root,'backup'),getXml:()=>xml,setXml:value=>{xml=value;},setNetwork:value=>{networkXml=value;},setState:value=>{state=value;},setSnapshots:value=>{snapshots=value;},setFailure:value=>{failure=value;},lose:async()=>{present=false;volumes.clear();await rm(row.disk);await rm(row.iso);await rm(path.join(registry,id+'.json'));}};
}
test('libvirt backup restores original UUID, MAC, disk bytes and retained installer after source loss',async t=>{
 const f=await fixture(t),created=await libvirtBackups('backup-create',id,{destination:f.bundle},f.vir,f.options);assert.equal(created.vmId,id);assert.equal(created.metadata.domainXml.includes(f.row.disk),false);
 await assert.rejects(libvirtBackups('backup-restore',null,{bundle:f.bundle},f.vir,f.options),/already exists/);await f.lose();
 const result=await libvirtBackups('backup-restore',null,{bundle:f.bundle},f.vir,f.options);assert.equal(result.id,id);const row=JSON.parse(await readFile(path.join(f.registry,id+'.json'),'utf8'));assert.equal(row.phase,'ready');assert.equal(await readFile(row.disk,'utf8'),'original system disk');assert.equal(await readFile(row.iso,'utf8'),'original retained installer');assert.match(f.getXml(),/52:54:00:12:34:56/);assert.match(f.getXml(),new RegExp(id));await inspectVmBackup(f.bundle);
});
test('libvirt refuses live guests, snapshot history and unrecognized device state',async t=>{
 const f=await fixture(t);f.setState('running');await assert.rejects(libvirtBackups('backup-create',id,{destination:f.bundle},f.vir,f.options),/fully stopped/);f.setState('shut off');f.setSnapshots('some-snapshot');await assert.rejects(libvirtBackups('backup-create',id,{destination:f.bundle},f.vir,f.options),/snapshot history/);f.setSnapshots('');f.setXml(f.getXml().replace('</devices>','<hostdev type="pci"/></devices>'));await assert.rejects(libvirtBackups('backup-create',id,{destination:f.bundle},f.vir,f.options),/Unsupported/);assert.equal(f.calls.some(([cmd])=>cmd==='vol-download'),false);
});
test('libvirt restore validates disk integrity and host XML before any volume allocation',async t=>{
 const f=await fixture(t);await libvirtBackups('backup-create',id,{destination:f.bundle},f.vir,f.options);await f.lose();const file=path.join(f.bundle,'manifest.json'),manifest=JSON.parse(await readFile(file,'utf8'));manifest.metadata.domainXml=manifest.metadata.domainXml.replace('/usr/bin/qemu-system-x86_64','/tmp/custom-host-executable');await writeFile(file,JSON.stringify(manifest));await assert.rejects(libvirtBackups('backup-restore',null,{bundle:f.bundle},f.vir,f.options),/Custom host emulator/);assert.equal(f.calls.some(([cmd])=>cmd==='vol-create-as'),false);await assert.rejects(lstat(path.join(f.registry,id+'.json')),{code:'ENOENT'});
});
for(const failure of ['upload','allocate'])test('interrupted libvirt '+failure+' retains an explicit ownership journal and never deletes uncertain volumes',async t=>{
 const f=await fixture(t);await libvirtBackups('backup-create',id,{destination:f.bundle},f.vir,f.options);await f.lose();f.setFailure(failure);await assert.rejects(libvirtBackups('backup-restore',null,{bundle:f.bundle},f.vir,f.options),/retained for explicit recovery/);const row=JSON.parse(await readFile(path.join(f.registry,id+'.json'),'utf8'));assert.equal(row.phase,'creating');assert.equal(Boolean(row.pendingVolume),failure==='allocate');assert.equal(f.volumes.size,1);assert.equal(f.calls.some(([cmd])=>cmd==='vol-delete'),false);await inspectVmBackup(f.bundle);await assert.rejects(libvirtBackups('backup-restore',null,{bundle:f.bundle},f.vir,f.options),/already exists/);
});
test('registry ownership lock excludes another manager while a backup is copying',async t=>{
 const f=await fixture(t),original=f.vir;let release,started;const gate=new Promise(resolve=>{release=resolve;}),copying=new Promise(resolve=>{started=resolve;});const vir=async(cmd,...args)=>{if(cmd==='vol-download'){started();await gate;}return original(cmd,...args);};
 const backup=persistentVMs('backup-create',id,{destination:f.bundle},vir,f.options);await copying;
 try{await assert.rejects(persistentVMs('start',id,{},vir,f.options),{code:'EEXIST'});}finally{release();}
 await backup;assert.equal(f.calls.some(([cmd])=>cmd==='start'),false);await assert.rejects(lstat(path.join(f.registry,'.operations.lock')),{code:'ENOENT'});
});
test('a same-name changed libvirt network is refused before restoration allocates volumes',async t=>{
 const f=await fixture(t);await libvirtBackups('backup-create',id,{destination:f.bundle},f.vir,f.options);await f.lose();f.setNetwork('<network><name>default</name><ip address="10.9.0.1"/></network>');await assert.rejects(libvirtBackups('backup-restore',null,{bundle:f.bundle},f.vir,f.options),/network definition changed/);assert.equal(f.calls.some(([cmd])=>cmd==='vol-create-as'),false);
});
test('configuration changes during libvirt disk download prevent backup publication',async t=>{
 const f=await fixture(t),vir=async(cmd,...args)=>{const result=await f.vir(cmd,...args);if(cmd==='vol-download')f.setXml(f.getXml().replace('<vcpu>1</vcpu>','<vcpu>2</vcpu>'));return result;};await assert.rejects(libvirtBackups('backup-create',id,{destination:f.bundle},vir,f.options),/configuration changed while copying/);await assert.rejects(lstat(f.bundle),{code:'ENOENT'});
});
