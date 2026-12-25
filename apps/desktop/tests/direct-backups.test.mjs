import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,copyFile,lstat,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {directBackups} from '../scripts/direct-backups.mjs';
import {inspectVmBackup} from '../scripts/vm-backups.mjs';
const id='12345678-1234-4321-8765-123456789abc',diskId='22345678-1234-4321-8765-123456789abc',networkId='32345678-1234-4321-8765-123456789abc';
async function fixture(t,{windows=false,cloud=false}={}){
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-direct-backup-'));t.after(()=>rm(root,{recursive:true,force:true}));const home=path.join(root,'VMs');await mkdir(home);const dir=path.join(home,id);await mkdir(dir);
 const profile={id,name:'PortableVM',cpu:2,ram:2048,size:windows?32:1,network:cloud?'shared:'+networkId:'Offline',ownedDisks:[{id:diskId,size:1}],accelerator:'tcg',bytes:0,media:false,guestProfile:windows?'windows10-uefi':'linux-bios',hardware:{version:1,controller:'virtio',display:'VGA',bootOrder:'c',nics:cloud?[{model:'virtio-net-pci',network:'shared:'+networkId,mac:'52:54:00:11:22:33'},{model:'virtio-net-pci',network:'Internet (NAT)',mac:'52:54:00:11:22:34'}]:[],disks:[],externalDisks:[],tpm:windows?'tpm-crb':'none'}};
 if(windows){const firmware=Buffer.from('protected firmware code');profile.firmwareConfig={version:1,mode:'protected-uefi',transport:'pio',codeSha256:createHash('sha256').update(firmware).digest('hex')};await writeFile(path.join(dir,'uefi-code.fd'),firmware);await writeFile(path.join(dir,'uefi-vars.json'),JSON.stringify({persisted:'enrolled guest keys'}));await writeFile(path.join(dir,'tpm.json'),JSON.stringify({version:1,owner:id,ready:true}));await writeFile(path.join(dir,'NVChip'),Buffer.alloc(16384,0x5a));}
 if(cloud){profile.provisioning={version:1,username:'labuser',address:'10.77.1.8',primaryNetwork:'shared:'+networkId};await writeFile(path.join(dir,'provisioning-key.json'),JSON.stringify({version:1,id,username:'labuser',clientKey:'original private readiness key',hostHash:'a'.repeat(64)}));await writeFile(path.join(dir,'cloud-init.iso'),'original NoCloud instance id and guest keys');await writeFile(path.join(home,'networks.json'),JSON.stringify([{id:networkId,name:'Lab',mode:'isolated',cidr:'10.77.1.0/24'}]));}
 await writeFile(path.join(dir,'machine.json'),JSON.stringify(profile));await writeFile(path.join(dir,'disk.qcow2'),'system disk data');await writeFile(path.join(dir,'data-'+diskId+'.qcow2'),'retained detached disk data');const calls=[];let backing=false,rows=[{...profile,state:'shut off',managed:true}];
 const options={qemuImg:'fixture-qemu-img',list:async()=>rows,capacity:async()=>{},space:async()=>({bavail:1024n**4n,bsize:4096n}),run:async(binary,args)=>{calls.push(args);if(args[0]==='info')return {stdout:JSON.stringify({format:'qcow2','virtual-size':path.basename(args.at(-1))==='disk.qcow2'?profile.size*1024**3:1024**3,...(backing?{'backing-filename':'not-captured.qcow2'}:{})})};if(args[0]==='convert'){await copyFile(args.at(-2),args.at(-1));return {stdout:''};}if(args[0]==='check')return {stdout:''};throw Error('Unexpected disk command');}};
 return {root,home,dir,profile,options,calls,destination:path.join(root,'external-backup'),setRows:value=>{rows=value;},setBacking:value=>{backing=value;}};
}
for(const kind of ['basic','windows','cloud'])test('offline '+kind+' backup restores original identity after source loss',async t=>{
 const f=await fixture(t,{windows:kind==='windows',cloud:kind==='cloud'}),before={};for(const name of await readdir(f.dir))before[name]=await readFile(path.join(f.dir,name));
 const created=await directBackups(f.home,'backup-create',id,{destination:f.destination},f.options);assert.equal(created.vmId,id);assert.equal(f.calls.filter(args=>args[0]==='convert').length,2);await assert.rejects(directBackups(f.home,'backup-restore',null,{bundle:f.destination},f.options),/already exists/);await rm(f.dir,{recursive:true});f.setRows([]);
 assert.deepEqual(await directBackups(f.home,'backup-restore',null,{bundle:f.destination},f.options),{id,name:f.profile.name,restored:true});for(const [name,bytes] of Object.entries(before))assert.deepEqual(await readFile(path.join(f.dir,name)),bytes,name+' was preserved');await inspectVmBackup(f.destination);assert.equal((await readdir(f.home)).includes('.nics.lock'),false);
});
test('live or ambiguous guests, in-tree destinations and independent resources are refused',async t=>{
 const f=await fixture(t);for(const state of ['running','unknown']){f.setRows([{...f.profile,state,managed:true}]);await assert.rejects(directBackups(f.home,'backup-create',id,{destination:f.destination},f.options),/fully stopped/);}f.setRows([{...f.profile,state:'shut off',managed:true}]);await assert.rejects(directBackups(f.home,'backup-create',id,{destination:path.join(f.dir,'unsafe')},f.options),/outside VM storage/);f.profile.hardware.externalDisks=[diskId];await writeFile(path.join(f.dir,'machine.json'),JSON.stringify(f.profile));await assert.rejects(directBackups(f.home,'backup-create',id,{destination:f.destination},f.options),/independent disks/);await assert.rejects(lstat(f.destination),{code:'ENOENT'});
});
test('backing chains and incomplete transient VM state are never published',async t=>{
 const f=await fixture(t);f.setBacking(true);await assert.rejects(directBackups(f.home,'backup-create',id,{destination:f.destination},f.options),/without backing chains/);assert.equal(f.calls.some(args=>args[0]==='convert'),false);f.setBacking(false);await writeFile(path.join(f.dir,'machine.tmp'),'interrupted change');await assert.rejects(directBackups(f.home,'backup-create',id,{destination:f.destination},f.options),/incomplete VM state/);await assert.rejects(lstat(f.destination),{code:'ENOENT'});
});
test('restore rejects missing or changed shared networks before publication',async t=>{
 const f=await fixture(t,{cloud:true});await directBackups(f.home,'backup-create',id,{destination:f.destination},f.options);await rm(f.dir,{recursive:true});f.setRows([]);await writeFile(path.join(f.home,'networks.json'),'[]');await assert.rejects(directBackups(f.home,'backup-restore',null,{bundle:f.destination},f.options),/no longer exists|unknown shared network/);await writeFile(path.join(f.home,'networks.json'),JSON.stringify([{id:networkId,name:'Changed',mode:'isolated',cidr:'10.77.1.0/24'}]));await assert.rejects(directBackups(f.home,'backup-restore',null,{bundle:f.destination},f.options),/missing or changed networks/);await assert.rejects(lstat(f.dir),{code:'ENOENT'});await inspectVmBackup(f.destination);
});
test('interrupted disk conversion retains the VM and publishes no backup',async t=>{
 const f=await fixture(t),run=f.options.run;f.options.run=async(binary,args)=>{if(args[0]==='convert'){await writeFile(args.at(-1),'partial disk');throw Error('Disk copy interrupted');}return run(binary,args);};await assert.rejects(directBackups(f.home,'backup-create',id,{destination:f.destination},f.options),/Disk copy interrupted/);assert.equal(await readFile(path.join(f.dir,'disk.qcow2'),'utf8'),'system disk data');await assert.rejects(lstat(f.destination),{code:'ENOENT'});assert.equal((await readdir(f.dir)).includes('running.lock'),false);
});
test('network and parent VNet definitions remain recoverable after losing host registries',async t=>{
 const f=await fixture(t,{cloud:true}),parentId='42345678-1234-4321-8765-123456789abc';
 const parent={id:parentId,name:'OriginalLab',cidr:'10.77.0.0/16'},network={id:networkId,name:'GuestSubnet',transport:'tcp',mode:'internal',cidr:'10.77.1.0/24',vnetId:parentId};
 await writeFile(path.join(f.home,'networks.json'),JSON.stringify([network]));await writeFile(path.join(f.home,'vnets.json'),JSON.stringify([parent]));
 await directBackups(f.home,'backup-create',id,{destination:f.destination},f.options);await rm(f.dir,{recursive:true});f.setRows([]);await rm(path.join(f.home,'networks.json'));await rm(path.join(f.home,'vnets.json'));
 const {manifest}=await inspectVmBackup(f.destination),dependency=manifest.metadata.networks[0];assert.deepEqual(dependency.definition,network);assert.deepEqual(dependency.parentVnet.definition,parent);assert.equal(dependency.definition.name,'GuestSubnet');assert.equal(dependency.parentVnet.definition.name,'OriginalLab');
 await assert.rejects(directBackups(f.home,'backup-restore',null,{bundle:f.destination},f.options),/no longer exists|unknown shared network/);await assert.rejects(lstat(f.dir),{code:'ENOENT'});
 // An administrator recreates the captured definitions explicitly; restore
 // itself never writes networks.json or vnets.json.
 await writeFile(path.join(f.home,'networks.json'),JSON.stringify([dependency.definition]));await assert.rejects(directBackups(f.home,'backup-restore',null,{bundle:f.destination},f.options),/unknown parent VNet/);
 await writeFile(path.join(f.home,'vnets.json'),JSON.stringify([dependency.parentVnet.definition]));await directBackups(f.home,'backup-restore',null,{bundle:f.destination},f.options);assert.equal(JSON.parse(await readFile(path.join(f.dir,'machine.json'),'utf8')).id,id);
 assert.deepEqual(JSON.parse(await readFile(path.join(f.home,'networks.json'),'utf8')),[network]);assert.deepEqual(JSON.parse(await readFile(path.join(f.home,'vnets.json'),'utf8')),[parent]);
});
test('recovery definitions are checked against their recorded network and VNet hashes',async t=>{
 const f=await fixture(t,{cloud:true}),parentId='42345678-1234-4321-8765-123456789abc';await writeFile(path.join(f.home,'networks.json'),JSON.stringify([{id:networkId,name:'GuestSubnet',mode:'internal',cidr:'10.77.1.0/24',vnetId:parentId}]));await writeFile(path.join(f.home,'vnets.json'),JSON.stringify([{id:parentId,name:'Lab',cidr:'10.77.0.0/16'}]));await directBackups(f.home,'backup-create',id,{destination:f.destination},f.options);await rm(f.dir,{recursive:true});f.setRows([]);
 const record=path.join(f.destination,'manifest.json'),original=JSON.parse(await readFile(record,'utf8'));
 for(const item of ['network','parent']){const tampered=structuredClone(original);if(item==='network')tampered.metadata.networks[0].definition.name='Changed';else tampered.metadata.networks[0].parentVnet.definition.name='Changed';await writeFile(record,JSON.stringify(tampered));await assert.rejects(directBackups(f.home,'backup-restore',null,{bundle:f.destination},f.options),/recovery definition or checksum/);await assert.rejects(lstat(f.dir),{code:'ENOENT'});}
 await writeFile(record,JSON.stringify(original));await inspectVmBackup(f.destination);
});
