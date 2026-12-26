import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {cloneStoppedVm,growStoppedVm,recoverDiskGrowth,lifecycleProfile,standaloneDisk} from '../scripts/vm-lifecycle.mjs';
const GiB=1024**3,id='11111111-1111-4111-8111-111111111111';
async function image(file){return JSON.parse(await readFile(file,'utf8'));}
async function run(_binary,args){
 const [action]=args;if(action==='info')return {stdout:JSON.stringify({format:'qcow2','virtual-size':(await image(args.at(-1))).size*GiB,...(await image(args.at(-1))).unsafe})};
 if(action==='check'){assert.equal((await image(args.at(-1))).data,'guest-sector-data');return {stdout:''};}
 if(action==='convert'){await writeFile(args.at(-1),await readFile(args.at(-2)));return {stdout:''};}
 if(action==='resize'){const file=args.at(-2),data=await image(file);await writeFile(file,JSON.stringify({...data,size:Number(args.at(-1).slice(0,-1))}));return {stdout:''};}throw Error('Unexpected QEMU command');
}
async function fixture(t){const home=await mkdtemp(path.join(tmpdir(),'vm-lifecycle-'));t.after(()=>rm(home,{recursive:true,force:true}));const directory=path.join(home,id);await mkdir(directory);const row={id,name:'Source',cpu:2,ram:2048,size:8,accelerator:'tcg',network:'Internet (NAT)',managed:true,state:'shut off',guestProfile:'linux-bios',ownedDisks:[],hardware:{version:1,controller:'virtio',display:'VGA',bootOrder:'c',disks:[],externalDisks:[],nics:[{id:'22222222-2222-4222-8222-222222222222',model:'virtio-net-pci',network:'Internet (NAT)',mac:'52:54:00:11:22:33'}]}};await writeFile(path.join(directory,'machine.json'),JSON.stringify(row));await writeFile(path.join(directory,'disk.qcow2'),JSON.stringify({size:8,data:'guest-sector-data'}));return {home,directory,row,binary:'fixture-qemu-img',run};}
test('clone creates an independent offline VM with fresh VM and NIC identities without changing its source',async t=>{
 const f=await fixture(t),before=await readFile(path.join(f.directory,'disk.qcow2'),'utf8');const result=await cloneStoppedVm({...f,name:'Clone',generalized:true});const profile=JSON.parse(await readFile(path.join(f.home,result.id,'machine.json'),'utf8'));assert.notEqual(profile.id,id);assert.notEqual(profile.hardware.nics[0].id,f.row.hardware.nics[0].id);assert.notEqual(profile.hardware.nics[0].mac,f.row.hardware.nics[0].mac);assert.equal(profile.hardware.nics[0].network,'Offline');assert.equal(profile.media,false);assert.equal(profile.rdpPort,null);assert.equal(await readFile(path.join(f.home,result.id,'disk.qcow2'),'utf8'),before);assert.equal(await readFile(path.join(f.directory,'disk.qcow2'),'utf8'),before);
});
test('clone failure never adopts a partial VM or changes the source',async t=>{
 const f=await fixture(t);await assert.rejects(cloneStoppedVm({...f,name:'Clone',generalized:true,checkpoint:async()=>{throw Error('Interrupted clone');}}),/Interrupted/);assert.deepEqual(await readdir(f.home),[id]);assert.equal((await image(path.join(f.directory,'disk.qcow2'))).size,8);
});
test('unsafe identities, ownership, resource sharing and unconfirmed guest generalization are refused',async t=>{
 const f=await fixture(t);for(const patch of [{state:'unknown'},{state:'running'},{managed:false},{error:'unresolved'},{name:'hp-postgres-123'},{name:'hp-images-123'},{hardware:{...f.row.hardware,tpm:'tpm-crb'}},{guestProfile:'windows11'},{ownedDisks:[{id}]},{hardware:{...f.row.hardware,externalDisks:[id]}}])assert.throws(()=>lifecycleProfile({...f.row,...patch}),/owned VM|Service-owned|BIOS|Detach/);
 assert.throws(()=>lifecycleProfile(f.row,{clone:true}),/generalized/);assert.throws(()=>lifecycleProfile({...f.row,provisioning:{}},{clone:true,generalized:true}),/Cloud-provisioned/);
});
test('standalone validation refuses backing chains, encryption and internal snapshots',async t=>{
 const f=await fixture(t);for(const unsafe of [{'backing-filename':'foreign.qcow2'},{encrypted:true},{'format-specific':{data:{'data-file':'external.raw'}}},{'format-specific':{data:{corrupt:true}}},{'format-specific':{data:{'dirty-flag':true}}},{snapshots:[{id:'1'}]}]){await writeFile(path.join(f.directory,'disk.qcow2'),JSON.stringify({size:8,data:'guest-sector-data',unsafe}));await assert.rejects(standaloneDisk(path.join(f.directory,'disk.qcow2'),f.binary,{run,size:8}),/standalone/);}
});
test('system disk grows without losing guest sectors and explicitly leaves filesystem expansion to the guest',async t=>{
 const f=await fixture(t),result=await growStoppedVm({...f,size:16});assert.equal(result.filesystemResizeRequired,true);assert.equal((await image(path.join(f.directory,'disk.qcow2'))).size,16);assert.equal((await image(path.join(f.directory,'disk.qcow2'))).data,'guest-sector-data');assert.equal(JSON.parse(await readFile(path.join(f.directory,'machine.json'),'utf8')).size,16);assert.deepEqual((await readdir(f.directory)).sort(),['disk.qcow2','machine.json']);await assert.rejects(growStoppedVm({...f,size:4}),/larger/);await assert.rejects(growStoppedVm({...f,size:513}),/larger/);
});
for(const phase of ['prepared','retained','swapped','configured'])test('interrupted disk growth at '+phase+' recovers a consistent disk/profile pair',async t=>{
 const f=await fixture(t);await assert.rejects(growStoppedVm({...f,size:16,checkpoint:async value=>{if(value===phase)throw Error('Interrupted growth');}}),/Interrupted/);await recoverDiskGrowth(f);await recoverDiskGrowth(f);const expected=phase==='configured'?16:8;assert.equal((await image(path.join(f.directory,'disk.qcow2'))).size,expected);assert.equal(JSON.parse(await readFile(path.join(f.directory,'machine.json'),'utf8')).size,expected);assert.equal((await image(path.join(f.directory,'disk.qcow2'))).data,'guest-sector-data');assert.deepEqual((await readdir(f.directory)).sort(),['disk.qcow2','machine.json']);
});
test('changed metadata during interrupted disk growth is preserved and blocks automatic recovery',async t=>{
 const f=await fixture(t);await assert.rejects(growStoppedVm({...f,size:16,checkpoint:async value=>{if(value==='swapped')throw Error('Interrupted');}}),/Interrupted/);await writeFile(path.join(f.directory,'machine.json'),JSON.stringify({...f.row,name:'Changed manually'}));await assert.rejects(recoverDiskGrowth(f),/configuration changed/);await access(path.join(f.directory,'disk-growth.json'));assert.equal((await readdir(f.directory)).some(name=>name.endsWith('.previous')),true);
});

// Opt-in/live disk-format coverage. This exercises qemu-img, not a booted guest.
import {execFile as realExecFile} from 'node:child_process';
import {promisify as realPromisify} from 'node:util';
import {open as realOpen} from 'node:fs/promises';
import {createHash as realCreateHash} from 'node:crypto';
const realExecute=realPromisify(realExecFile),qemuImg=process.env.VM_LIFECYCLE_QEMU_IMG||'qemu-img';
const qemuAvailable=await realExecute(qemuImg,['--version'],{windowsHide:true,timeout:5000}).then(()=>true,()=>false);
const liveSkip=qemuAvailable?false:'qemu-img is not installed; real QCOW2 lifecycle coverage is unverified';
async function liveFixture(t){
 const f=await fixture(t),raw=path.join(f.home,'known-sectors.raw'),handle=await realOpen(raw,'wx');try{await handle.truncate(8*GiB);for(const [offset,value]of [[0,0x42],[1048576,0x73],[8*GiB-512,0xa6]])await handle.write(Buffer.alloc(512,value),0,512,offset);await handle.sync();}finally{await handle.close();}
 await realExecute(qemuImg,['convert','-f','raw','-O','qcow2',raw,path.join(f.directory,'disk.qcow2')],{windowsHide:true,timeout:60000});return {...f,raw,binary:qemuImg,run:realExecute};
}
async function imageHash(file){return realCreateHash('sha256').update(await readFile(file)).digest('hex');}
test('real QEMU clone and disk growth preserve known guest sectors and leave cloning source unchanged',{skip:liveSkip},async t=>{
 const f=await liveFixture(t),source=path.join(f.directory,'disk.qcow2'),before=await imageHash(source),cloned=await cloneStoppedVm({...f,name:'RealClone',generalized:true}),copy=path.join(f.home,cloned.id,'disk.qcow2');
 assert.equal(await imageHash(source),before);await realExecute(qemuImg,['compare','-f','qcow2','-F','raw',copy,f.raw],{windowsHide:true,timeout:60000});
 await growStoppedVm({...f,size:16});const info=JSON.parse((await realExecute(qemuImg,['info','--output=json',source])).stdout);assert.equal(info['virtual-size'],16*GiB);await realExecute(qemuImg,['compare','-f','qcow2','-F','raw',source,f.raw],{windowsHide:true,timeout:60000});await realExecute(qemuImg,['compare','-f','qcow2','-F','raw',copy,f.raw],{windowsHide:true,timeout:60000});
});
test('real QEMU interrupted growth restores the retained original disk before metadata commit',{skip:liveSkip},async t=>{
 const f=await liveFixture(t),source=path.join(f.directory,'disk.qcow2'),before=await imageHash(source);await assert.rejects(growStoppedVm({...f,size:16,checkpoint:async phase=>{if(phase==='swapped')throw Error('Live disk swap interrupted');}}),/interrupted/);await recoverDiskGrowth(f);assert.equal(await imageHash(source),before);assert.equal(JSON.parse(await readFile(path.join(f.directory,'machine.json'),'utf8')).size,8);await realExecute(qemuImg,['compare','-f','qcow2','-F','raw',source,f.raw],{windowsHide:true,timeout:60000});
});

for(const phase of ['swapped','configured'])test('growth recovery preserves a modified retained disk at '+phase+' instead of restoring or deleting foreign bytes',async t=>{
 const f=await fixture(t);await assert.rejects(growStoppedVm({...f,size:16,checkpoint:async value=>{if(value===phase)throw Error('Interrupted');}}),/Interrupted/);const journal=JSON.parse(await readFile(path.join(f.directory,'disk-growth.json'),'utf8')),prior=path.join(f.directory,'.growth-'+journal.id+'.previous'),currentBefore=await readFile(path.join(f.directory,'disk.qcow2'),'utf8'),profileBefore=await readFile(path.join(f.directory,'machine.json'),'utf8');const foreign=JSON.stringify({size:8,data:'foreign guest bytes'});await writeFile(prior,foreign);
 await assert.rejects(recoverDiskGrowth(f),/identity or contents changed/);assert.equal(await readFile(prior,'utf8'),foreign);assert.equal(await readFile(path.join(f.directory,'disk.qcow2'),'utf8'),currentBefore);assert.equal(await readFile(path.join(f.directory,'machine.json'),'utf8'),profileBefore);await access(path.join(f.directory,'disk-growth.json'));
});
for(const phase of ['prepared','swapped'])test('growth recovery preserves a modified staged disk at '+phase+' before rollback cleanup',async t=>{
 const f=await fixture(t);await assert.rejects(growStoppedVm({...f,size:16,checkpoint:async value=>{if(value===phase)throw Error('Interrupted');}}),/Interrupted/);const journal=JSON.parse(await readFile(path.join(f.directory,'disk-growth.json'),'utf8')),file=phase==='prepared'?path.join(f.directory,'.growth-'+journal.id+'.qcow2'):path.join(f.directory,'disk.qcow2'),foreign=JSON.stringify({size:16,data:'new user bytes in grown image'});await writeFile(file,foreign);
 await assert.rejects(recoverDiskGrowth(f),/identity or contents changed/);assert.equal(await readFile(file,'utf8'),foreign);await access(path.join(f.directory,'disk-growth.json'));
});
test('growth recovery refuses a replaced retained image even when its bytes match the original',async t=>{
 const {rename,copyFile}=await import('node:fs/promises'),f=await fixture(t);await assert.rejects(growStoppedVm({...f,size:16,checkpoint:async phase=>{if(phase==='swapped')throw Error('Interrupted');}}),/Interrupted/);const journal=JSON.parse(await readFile(path.join(f.directory,'disk-growth.json'),'utf8')),prior=path.join(f.directory,'.growth-'+journal.id+'.previous');await rename(prior,prior+'.saved');await copyFile(prior+'.saved',prior);
 await assert.rejects(recoverDiskGrowth(f),/identity or contents changed/);assert.equal(await readFile(prior,'utf8'),await readFile(prior+'.saved','utf8'));await access(path.join(f.directory,'disk-growth.json'));
});
test('legacy growth journals without recorded disk ownership are preserved rather than guessed',async t=>{
 const f=await fixture(t);await assert.rejects(growStoppedVm({...f,size:16,checkpoint:async phase=>{if(phase==='swapped')throw Error('Interrupted');}}),/Interrupted/);const file=path.join(f.directory,'disk-growth.json'),journal=JSON.parse(await readFile(file,'utf8'));journal.version=1;delete journal.source;delete journal.staged;await writeFile(file,JSON.stringify(journal));const before=(await readdir(f.directory)).sort();await assert.rejects(recoverDiskGrowth(f),/Invalid disk growth journal/);assert.deepEqual((await readdir(f.directory)).sort(),before);
});

// Reusing the destination name can change creation times through NTFS filename
// tunneling. The recorded volume/file index and bytes must still match, and
// existing same-byte replacement tests must continue refusing a different file.
test('successive disk growth transactions survive destination name reuse',async t=>{
 const f=await fixture(t);await growStoppedVm({...f,size:16});
 await assert.rejects(growStoppedVm({...f,row:{...f.row,size:16},size:32,checkpoint:async phase=>{if(phase==='swapped')throw Error('Interrupted second growth');}}),/Interrupted/);
 await recoverDiskGrowth(f);assert.equal((await image(path.join(f.directory,'disk.qcow2'))).size,16);assert.equal(JSON.parse(await readFile(path.join(f.directory,'machine.json'),'utf8')).size,16);
 await growStoppedVm({...f,row:{...f.row,size:16},size:32});assert.equal((await image(path.join(f.directory,'disk.qcow2'))).size,32);assert.equal((await image(path.join(f.directory,'disk.qcow2'))).data,'guest-sector-data');assert.deepEqual((await readdir(f.directory)).sort(),['disk.qcow2','machine.json']);
});
