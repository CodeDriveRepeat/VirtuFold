import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,symlink,stat,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {configurationAllocation,capacitySnapshot,assessCapacity,defaultReserve,saveReserve,readReserve,hostCapacity,libvirtMachines} from '../scripts/host-capacity.mjs';
const GiB=2**30;
const snapshot=(overrides={})=>capacitySnapshot({threads:8,memoryBytes:16*GiB,availableMemoryBytes:10*GiB,storage:{totalBytes:100*GiB,availableBytes:50*GiB,committedBytes:20*GiB},reserve:defaultReserve,machines:[],...overrides});
test('host budgets preserve RAM and disk headroom including lazy VM allocations',()=>{
 const capacity=snapshot({machines:[{state:'running',cpu:2,ram:2048},{state:'shut off',cpu:8,ram:8192}]});
 assert.equal(capacity.cpu.budget,6);assert.equal(capacity.memory.budgetBytes,6*GiB);assert.equal(capacity.storage.budgetBytes,25*GiB);
 assert.equal(assessCapacity(capacity,[{cpu:2,ram:2048,size:8},{cpu:2,ram:2048,size:8}]).ready,true);
 for(const request of [{cpu:7},{ram:6145},{size:26}])assert.equal(assessCapacity(capacity,[request]).ready,false);
 assert.equal(assessCapacity(snapshot({reserve:{memoryMiB:8192,cpuThreads:7,diskGiB:40}}),[{cpu:2,ram:1024,size:1}]).ready,false);
});
test('unknown telemetry and exhausted disk reserves fail closed even on startup',()=>{
 for(const state of ['unknown',undefined,'unexpected'])assert.equal(assessCapacity(snapshot({machines:[{state,cpu:1,ram:1024}]}),[{cpu:1,ram:512}]).ready,false);
 assert.equal(assessCapacity(snapshot({storage:{totalBytes:100*GiB,availableBytes:4*GiB}}),[{cpu:1,ram:512}]).ready,false);
 assert.equal(assessCapacity({error:'Measurement failed'},[{cpu:1}]).ready,false);
 for(const overrides of [{threads:NaN},{availableMemoryBytes:-1},{storage:{totalBytes:100,availableBytes:101}}])assert.throws(()=>snapshot(overrides),/capacity measurements/);
});
test('resource requests reject malformed data, overflow and duplicate plan identities',()=>{
 for(const requests of [null,[],Array(65).fill({}),[null],[[]],[{cpu:-1}],[{ram:1.2}],[{size:Number.MAX_SAFE_INTEGER}],[{name:3}],[{name:'same'},{name:'same'}],[{cpu:1,unexpected:true}]])assert.throws(()=>assessCapacity(snapshot(),requests));
});
test('reserve persistence validates bounds, is private and refuses symlinks or corruption',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'virtufold-reserve-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=path.join(dir,'policy.json');
 assert.deepEqual(await readReserve(file),defaultReserve);
 for(const value of [{...defaultReserve,memoryMiB:0},{...defaultReserve,diskGiB:0},{...defaultReserve,cpuThreads:-1},{...defaultReserve,extra:true}])await assert.rejects(saveReserve(value,file));
 await saveReserve({...defaultReserve,memoryMiB:4096},file);assert.equal((await readReserve(file)).memoryMiB,4096);if(process.platform!=='win32')assert.equal((await stat(file)).mode&0o777,0o600);
 assert.deepEqual(await readdir(dir),['policy.json']);await writeFile(file,'invalid');await assert.rejects(readReserve(file));
 if(process.platform!=='win32'){const link=path.join(dir,'link');await symlink(file,link);await assert.rejects(readReserve(link),/regular file/);await assert.rejects(saveReserve(defaultReserve,link),/regular file/);}
});
test('libvirt capacity includes unallocated sparse volumes and fails on invalid pool data',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'virtufold-pool-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const vir=async(command)=>command==='pool-info'?`Capacity: ${100*GiB}\nAvailable: ${50*GiB}`:command==='vol-list'?'sparse.qcow2':`Capacity: ${20*GiB}\nAllocation: ${2*GiB}`;
 const capacity=await hostCapacity({vir,reserveFile:path.join(dir,'missing')});assert.equal(capacity.storage.committedBytes,18*GiB);assert.equal(capacity.storage.budgetBytes,27*GiB);
 const failed=await hostCapacity({vir:async()=>'',reserveFile:path.join(dir,'missing')});assert.equal(assessCapacity(failed,[{cpu:1}]).ready,false);
 const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';const machines=await libvirtMachines(async(command)=>command==='list'?id:'Name: example\nState: running\nCPU(s): 2\nMax memory: 2097152 KiB');assert.equal(machines[0].ram,2048);
});

test('offline attachment removal needs no deployment budget; resource increases still require admission',()=>{
 const vm={cpu:2,ram:1024,ownedDisks:[{id:'retained',size:4}]};
 assert.deepEqual(configurationAllocation(vm,2,1024,[]),{cpu:0,ram:0,size:0});assert.deepEqual(configurationAllocation(vm,1,512,vm.ownedDisks),{cpu:0,ram:0,size:0});
 assert.deepEqual(configurationAllocation(vm,3,2048,[...vm.ownedDisks,{id:'new',size:8}]),{cpu:3,ram:2048,size:8});assert.deepEqual(configurationAllocation(vm,2,1024,[{id:'new',size:8}]),{cpu:0,ram:0,size:8});
 const exhausted=snapshot({reserve:{memoryMiB:1048576,cpuThreads:8,diskGiB:5}});assert.equal(assessCapacity(exhausted,[configurationAllocation(vm,2,1024,[])]).ready,true);assert.equal(assessCapacity(exhausted,[configurationAllocation(vm,3,2048,[])]).ready,false);
});
