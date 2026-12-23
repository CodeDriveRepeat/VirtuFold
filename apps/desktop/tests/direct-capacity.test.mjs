import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import childProcess from 'node:child_process';
import {promisify} from 'node:util';
import {syncBuiltinESMExports} from 'node:module';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,rmdir} from 'node:fs/promises';
import path from 'node:path';

test('configuration ignores its own lock but additional disks and snapshot copies honor reserve',async t=>{
 const originalExec=childProcess.execFile;
 const root=await mkdtemp(path.join(os.tmpdir(),'virtufold-direct-capacity-'));
 t.after(async()=>{childProcess.execFile=originalExec;t.mock.restoreAll();syncBuiltinESMExports();await rm(root,{recursive:true,force:true})});
 t.mock.method(os,'homedir',()=>root);
 const commands=[];const fake=()=>assert.fail('Only the synthetic command handler is allowed');
 fake[promisify.custom]=async(binary,args)=>{commands.push(args);assert.deepEqual(args,['-device','help']);return {stdout:'name "VGA"',stderr:''};};
 childProcess.execFile=fake;syncBuiltinESMExports();
 const {direct}=await import('../scripts/direct.mjs');const {saveReserve,hostCapacity}=await import('../scripts/host-capacity.mjs');
 const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',home=path.join(root,'VMs/VirtuFold'),dir=path.join(home,id);
 await mkdir(dir,{recursive:true});await writeFile(path.join(dir,'disk.qcow2'),'synthetic sparse disk');
 const profile={id,name:'Synthetic',cpu:1,ram:512,size:1,network:'Offline',media:false,bytes:0};await writeFile(path.join(dir,'machine.json'),JSON.stringify(profile));
 await saveReserve({memoryMiB:512,cpuThreads:0,diskGiB:1});
 const hardware={version:1,controller:'virtio',display:'VGA',bootOrder:'c',nics:[],disks:[],externalDisks:[]};
 await direct('configure',id,{cpu:1,ram:512,hardware});assert.equal((await direct('list'))[0].state,'shut off');
 await mkdir(path.join(home,'.nics.lock'));
 try{
  for(const [action,data] of [['snapshot-create',{name:'Concurrent copy'}],['mount',{iso:path.join(root,'not-opened.iso')}]])await assert.rejects(direct(action,id,data),/Another manager is changing network interfaces/);
 }finally{await rmdir(path.join(home,'.nics.lock'));}
 assert.equal((await readdir(dir)).includes('running.lock'),false);
 const capacity=await hostCapacity({storagePath:home,machines:await direct('list')});assert.ok(capacity.storage.committedBytes>0,'sparse root disk growth consumes the budget');
 const before=await readFile(path.join(dir,'machine.json'),'utf8');await saveReserve({memoryMiB:512,cpuThreads:0,diskGiB:1048576});
 await assert.rejects(direct('configure',id,{cpu:1,ram:512,hardware:{...hardware,disks:[{id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',size:1}]}}),error=>error.preflight?.ready===false);
 await assert.rejects(direct('disk',null,{size:1}),error=>error.preflight?.ready===false);
 await assert.rejects(direct('snapshot-create',id,{name:'Blocked copy'}),error=>error.preflight?.ready===false);
 assert.equal(await readFile(path.join(dir,'machine.json'),'utf8'),before);assert.equal((await readdir(dir)).some(name=>name.startsWith('data-')||name==='running.lock'),false);
 assert.equal(commands.length,2,'only synthetic device queries occurred');
});
