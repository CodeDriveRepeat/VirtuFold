import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import {syncBuiltinESMExports} from 'node:module';
import path from 'node:path';
import {acquireOwnedLock} from '../scripts/owned-lock.mjs';
import {mkdtemp, mkdir, writeFile, rm, rmdir, readFile} from 'node:fs/promises';

test('a surviving QEMU lock protects its disk and media after manager restart',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'virtufold-profile-'));
 t.after(async()=>{t.mock.restoreAll();syncBuiltinESMExports();await rm(root,{recursive:true,force:true})});
 t.mock.method(os,'homedir',()=>root);
 syncBuiltinESMExports();
 const {direct}=await import('../scripts/direct.mjs');
 const inventoryForTest=()=>direct('inventory',null,null,async()=>[{id:'tcg',available:true}],async()=>({available:false,adapters:[],reason:'Fixture bridge prerequisites'}));
 const empty=await inventoryForTest();
 assert.equal(empty.accelerators[0].id,'tcg');
 assert.equal(empty.networks.length,2);
 assert.equal(empty.capabilities.backend,'direct-qemu');
 assert.equal(empty.capabilities.operations.vm.includes('console'),true);
 await assert.rejects(direct('console'),/Unknown machine/);
 assert.deepEqual(empty.networkModes,['Offline','Internet (NAT)']);
 const id='12345678-1234-4321-8765-123456789abc';
 const dir=path.join(root,'VMs','VirtuFold',id);
 const lock=path.join(dir,'running.lock');
 await mkdir(lock,{recursive:true});
 await writeFile(path.join(dir,'machine.json'),JSON.stringify({id,name:'Linux',ram:1024,cpu:1,size:2,bytes:32775,media:true,network:'Offline'}));
 const disk=path.join(dir,'disk.qcow2');
 await writeFile(disk,'keep');
 assert.equal((await direct('list'))[0].state,'unknown');
 for(const action of ['remove','eject','start'])await assert.rejects(direct(action,id),/ownership is unresolved/);
 assert.equal(await readFile(disk,'utf8'),'keep');
 await rmdir(lock);
 await direct('eject',id);
 assert.equal((await direct('list'))[0].media,false);
 if(['linux','win32'].includes(process.platform)){
  const lease=await acquireOwnedLock(lock,'worker');
  await writeFile(path.join(lock,'owner.json'),JSON.stringify({...lease,boot:lease.boot.startsWith('linux:')?'linux:00000000-0000-0000-0000-000000000000':'win32:00000000-0000-0000-0000-000000000000'}));
  assert.equal((await direct('list'))[0].state,'shut off','verified old-boot ownership reconciles during inventory');
  assert.equal(await readFile(disk,'utf8'),'keep','inventory recovery cannot alter guest storage');
 }

 const broken='22345678-1234-4321-8765-123456789abc';
 const badDir=path.join(path.dirname(dir),broken);
 await mkdir(badDir);
 await writeFile(path.join(badDir,'machine.json'),'{');
 await mkdir(path.join(path.dirname(dir),'.creating-'+id));
 const inventory=await inventoryForTest();
 assert.equal(inventory.machines.length,2);
 assert.equal(inventory.machines.find(vm=>vm.id===broken).state,'unknown');
 assert.equal(inventory.machines.find(vm=>vm.id===id).state,'shut off');
 assert.equal(inventory.volumes.length,1);
 await assert.rejects(direct('remove',broken),/profile/);
 await rm(badDir,{recursive:true});
 await direct('remove',id);
 assert.deepEqual(await direct('list'),[]);
});
