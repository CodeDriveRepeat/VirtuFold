import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createBackupScheduler} from '../scripts/backup-schedules.mjs';
const vmId='12345678-1234-1234-1234-123456789abc';
test('running guests are skipped visibly; overdue schedule survives manager restart',async()=>{const directory=await mkdtemp(path.join(os.tmpdir(),'schedule-'));let calls=0;const options={directory,listVms:async()=>[{id:vmId,state:'running'}],createBackup:async()=>{calls++;},inspectBackup:async()=>({manifest:{id:vmId,vmId}})};try{await createBackupScheduler(options).configure({vmId});const next=createBackupScheduler(options);await next.tick();assert.equal(calls,0);assert.match((await next.list())[0].error,/stopped/);}finally{await rm(directory,{recursive:true,force:true});}});
test('rejects unbounded retention and path-like VM identifiers',async()=>{const scheduler=createBackupScheduler({directory:'/unused'});await assert.rejects(scheduler.configure({vmId,retain:100}));await assert.rejects(scheduler.configure({vmId:'../../etc'}));});
test('retention removes only verified recorded points and persists new backup first',async()=>{const {mkdir,writeFile,readFile}=await import('node:fs/promises');const directory=await mkdtemp(path.join(os.tmpdir(),'retention-'));let clock=1000;const opts={directory,now:()=>clock,listVms:async()=>[{id:vmId,state:'shut off'}],createBackup:async(id,dest)=>{await mkdir(dest);await writeFile(path.join(dest,'manifest.json'),JSON.stringify({vmId:id,id:path.basename(dest)}));},inspectBackup:async dir=>({manifest:JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8'))})};try{const scheduler=createBackupScheduler(opts);await scheduler.configure({vmId,retain:1,intervalHours:1});await scheduler.tick();const first=(await scheduler.list())[0].points[0].id;clock+=3600001;await scheduler.tick();const rows=await scheduler.list();assert.equal(rows[0].points.length,1);assert.notEqual(rows[0].points[0].id,first);await assert.rejects(readFile(path.join(directory,'points',first,'manifest.json')),e=>e.code==='ENOENT');assert.equal(rows[0].error,'');}finally{await rm(directory,{recursive:true,force:true});}});
test('backup failure remains visible and disable retains points/configuration',async()=>{const directory=await mkdtemp(path.join(os.tmpdir(),'failure-'));try{const options={directory,listVms:async()=>[{id:vmId,state:'shut off'}],createBackup:async()=>{throw Error('Disk full');},inspectBackup:async()=>assert.fail()};const scheduler=createBackupScheduler(options);await scheduler.configure({vmId});await scheduler.tick();assert.match((await scheduler.list())[0].error,/Disk full/);await scheduler.remove(vmId);assert.equal((await scheduler.list())[0].enabled,false);await scheduler.configure({vmId});assert.equal((await scheduler.list())[0].enabled,true);}finally{await rm(directory,{recursive:true,force:true});}});
test('another live scheduler cannot mutate config during backup',async()=>{const {mkdir,writeFile,readFile}=await import('node:fs/promises');const directory=await mkdtemp(path.join(os.tmpdir(),'schedule-busy-'));let ready,finish;const started=new Promise(resolve=>ready=resolve),hold=new Promise(resolve=>finish=resolve);const options={directory,listVms:async()=>[{id:vmId,state:'shut off'}],createBackup:async(id,dest)=>{ready();await hold;await mkdir(dest);await writeFile(path.join(dest,'manifest.json'),JSON.stringify({id:path.basename(dest),vmId:id}));},inspectBackup:async dir=>({manifest:JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8'))})};try{const first=createBackupScheduler(options);await first.configure({vmId});const work=first.tick();await started;await assert.rejects(createBackupScheduler(options).configure({vmId,retain:2}));finish();await work;assert.equal((await first.list())[0].retain,3);}finally{finish?.();await rm(directory,{recursive:true,force:true});}});

async function retentionFixture(t){
 const fs=await import('node:fs/promises'),directory=await fs.mkdtemp(path.join(os.tmpdir(),'retention-recovery-')),clock={now:1000};let hook=async()=>{};
 t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const options={directory,now:()=>clock.now,listVms:async()=>[{id:vmId,state:'shut off'}],checkpoint:(phase,value)=>hook(phase,value),createBackup:async(id,bundle)=>{await fs.mkdir(path.join(bundle,'nested'),{recursive:true});await fs.writeFile(path.join(bundle,'manifest.json'),JSON.stringify({vmId:id,id:path.basename(bundle)}));await fs.writeFile(path.join(bundle,'disk.qcow2'),'verified guest disk bytes');await fs.writeFile(path.join(bundle,'nested','owned.txt'),'verified auxiliary data');},inspectBackup:async bundle=>({manifest:JSON.parse(await fs.readFile(path.join(bundle,'manifest.json'),'utf8'))})};
 const scheduler=createBackupScheduler(options);await scheduler.configure({vmId,retain:1,intervalHours:1});await scheduler.tick();const old=(await scheduler.list())[0].points[0];clock.now+=3600001;
 return {fs,directory,clock,options,scheduler,old,setHook:value=>{hook=value;}};
}
for(const phase of ['prune-prepared','prune-deleted'])test('retention resumes '+phase+' interruption from its durable exact-point record',async t=>{
 const f=await retentionFixture(t);let interrupted=false;
 f.setHook(async value=>{if(value===phase&&!interrupted){interrupted=true;const stored=JSON.parse(await f.fs.readFile(path.join(f.directory,'schedules.json'),'utf8'))[0];assert.equal(stored.points.length,2);assert.equal(stored.pruning.id,f.old.id);const newest=stored.points.at(-1);assert.equal(await f.fs.readFile(path.join(newest.bundle,'disk.qcow2'),'utf8'),'verified guest disk bytes');throw Error('Injected retention termination');}});
 await f.scheduler.tick();let row=(await f.scheduler.list())[0];assert.equal(row.points.length,2);assert.equal(row.pruning.id,f.old.id);assert.match(row.error,/Injected retention/);
 if(phase==='prune-prepared')await f.fs.access(f.old.bundle);else await assert.rejects(f.fs.access(f.old.bundle),{code:'ENOENT'});
 const unrelated=path.join(f.directory,'points','unrelated-user-folder');await f.fs.mkdir(unrelated);await f.fs.writeFile(path.join(unrelated,'keep'),'user data');
 const restarted=createBackupScheduler(f.options);await restarted.tick();row=(await restarted.list())[0];assert.equal(row.points.length,1);assert.notEqual(row.points[0].id,f.old.id);assert.equal(row.pruning,undefined);assert.equal(row.error,'');await assert.rejects(f.fs.access(f.old.bundle),{code:'ENOENT'});assert.equal(await f.fs.readFile(path.join(unrelated,'keep'),'utf8'),'user data');
});
test('retention resumes a partially deleted already-verified point even if its manifest was removed',async t=>{
 const f=await retentionFixture(t);let interrupted=false;
 f.setHook(async(phase,{target})=>{if(phase==='prune-before-delete'&&!interrupted){interrupted=true;await f.fs.unlink(path.join(target,'manifest.json'));await f.fs.rm(path.join(target,'nested'),{recursive:true});throw Error('Injected partial deletion');}});
 await f.scheduler.tick();assert.equal((await f.scheduler.list())[0].pruning.id,f.old.id);assert.equal(await f.fs.readFile(path.join(f.old.bundle,'disk.qcow2'),'utf8'),'verified guest disk bytes');
 const restarted=createBackupScheduler(f.options);await restarted.tick();const row=(await restarted.list())[0];assert.equal(row.points.length,1);assert.equal(row.pruning,undefined);await assert.rejects(f.fs.access(f.old.bundle),{code:'ENOENT'});assert.equal(await f.fs.readFile(path.join(row.points[0].bundle,'disk.qcow2'),'utf8'),'verified guest disk bytes');
});
test('retention preserves a conflicting foreign manifest after interruption instead of authorizing deletion by folder name',async t=>{
 const f=await retentionFixture(t);let interrupted=false;f.setHook(async phase=>{if(phase==='prune-prepared'&&!interrupted){interrupted=true;throw Error('Injected termination');}});await f.scheduler.tick();
 const foreign=JSON.stringify({id:f.old.manifestId,vmId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'});await f.fs.writeFile(path.join(f.old.bundle,'manifest.json'),foreign);
 const restarted=createBackupScheduler(f.options);await restarted.tick();const row=(await restarted.list())[0];assert.equal(row.pruning.id,f.old.id);assert.equal(row.points.length,2);assert.match(row.error,/contents changed/);assert.equal(await f.fs.readFile(path.join(f.old.bundle,'manifest.json'),'utf8'),foreign);assert.equal(await f.fs.readFile(path.join(f.old.bundle,'disk.qcow2'),'utf8'),'verified guest disk bytes');
});
test('retention preserves a replacement directory and new unrecorded files during pending deletion',async t=>{
 for(const replace of [false,true]){
  const f=await retentionFixture(t);let interrupted=false;f.setHook(async phase=>{if(phase==='prune-prepared'&&!interrupted){interrupted=true;throw Error('Injected termination');}});await f.scheduler.tick();
  if(replace){await f.fs.rename(f.old.bundle,f.old.bundle+'.saved');await f.fs.mkdir(f.old.bundle);}await f.fs.writeFile(path.join(f.old.bundle,'foreign-notes'),'never delete these notes');
  const restarted=createBackupScheduler(f.options);await restarted.tick();const row=(await restarted.list())[0];assert.equal(row.points.length,2);assert.match(row.error,replace?/directory identity changed/:/contents changed/);assert.equal(await f.fs.readFile(path.join(f.old.bundle,'foreign-notes'),'utf8'),'never delete these notes');if(replace)assert.equal(await f.fs.readFile(path.join(f.old.bundle+'.saved','disk.qcow2'),'utf8'),'verified guest disk bytes');
 }
});

test('retention preserves files added after the final point observation',async t=>{
 const f=await retentionFixture(t);let inserted=false;
 f.setHook(async(phase,{target})=>{if(phase==='prune-before-delete'&&!inserted){inserted=true;await f.fs.writeFile(path.join(target,'new-user-notes'),'preserve newly added notes');}});
 await f.scheduler.tick();
 assert.equal(await f.fs.readFile(path.join(f.old.bundle,'new-user-notes'),'utf8'),'preserve newly added notes');
 const row=(await f.scheduler.list())[0];assert.equal(row.pruning.id,f.old.id);assert.equal(row.points.length,2);assert.match(row.error,/changed|not empty|ENOTEMPTY/);
});

test('retention never recursively removes an unrecorded nested file added during deletion',async t=>{
 const f=await retentionFixture(t);let inserted=false;
 f.setHook(async(phase,{target})=>{if(phase==='prune-file-deleted'&&!inserted){inserted=true;await f.fs.writeFile(path.join(target,'nested','new-note'),'retain this nested user file');}});
 await f.scheduler.tick();assert.equal(inserted,true);
 assert.equal(await f.fs.readFile(path.join(f.old.bundle,'nested','new-note'),'utf8'),'retain this nested user file');
 const row=(await f.scheduler.list())[0];assert.equal(row.points.length,2);assert.equal(row.pruning.id,f.old.id);assert.match(row.error,/not empty|ENOTEMPTY/);
 assert.equal(await f.fs.readFile(path.join(row.points[1].bundle,'disk.qcow2'),'utf8'),'verified guest disk bytes');
});
