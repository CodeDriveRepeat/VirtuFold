import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';

test('Linux HTTP shutdown completes while an ISO upload is held; resource mutation waits', {timeout:15000,skip:process.platform!=='linux'?'Exercises Linux libvirt import and host command scheduling':false},async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-http-import-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/service-host.mjs','scripts/serve.mjs','--no-open'],{
  env:{...process.env,VIRTUFOLD_PORT:'1446',VIRTUFOLD_TEST_HOST:root,XDG_STATE_HOME:root},stdio:['ignore','pipe','pipe']
 });
 t.after(async()=>{
  if(child.exitCode===null && child.signalCode===null){child.kill();await once(child,'exit');}
  await rm(root,{recursive:true,force:true});
 });
 let stderr='';child.stderr.on('data',data=>stderr+=data);
 await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error(stderr||'Server exited before startup')})]);
 const base='http://127.0.0.1:1446';
 const {token}=await fetch(base+'/api/session').then(r=>r.json());
 const diagnostics=await fetch(base+'/api/host/diagnostics').then(r=>r.json());assert.equal(diagnostics.checks.find(check=>check.id==='backend').status,'ready','diagnostics use the actual libvirt host inventory adapter');
 const post=(url,body={})=>fetch(base+url,{method:'POST',headers:{Origin:base,'X-VirtuFold-Token':token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 for(const route of ['/api/host/reserve','/api/host/preflight','/api/persistent-vms/import','/api/persistent-vms/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/snapshot-create','/api/persistent-vms/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/snapshot-restore','/api/persistent-vms/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/snapshot-delete']){
  const rejected=await fetch(base+route,{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:'{}'});
  assert.equal(rejected.status,403,'new mutations require the local session token');
 }
 const oversized=await post('/api/persistent-vms/import',{padding:'x'.repeat(8193)});assert.equal(oversized.status,413);
 const unsupported=await post('/api/persistent-vms',{guestProfile:'windows11'});
 assert.equal(unsupported.status,405);assert.equal((await unsupported.json()).outcome,'unsupported');
 const reserve={memoryMiB:1048576,cpuThreads:0,diskGiB:5};
 assert.equal((await post('/api/host/reserve',reserve)).status,200);
 const preflight=await post('/api/host/preflight',{requests:[{name:'new',cpu:1,ram:512,size:1}]});assert.equal((await preflight.json()).ready,false);
 const iso=path.join(root,'installer.iso'),media=Buffer.alloc(33000);media.write('CD001',32769);await writeFile(iso,media);
 const refused=await post('/api/persistent-vms',{name:'blocked',iso,cpu:1,ram:512,size:1,networkId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'});assert.equal(refused.status,409);assert.equal((await refused.json()).preflight.ready,false);
 assert.equal((await post('/api/host/reserve',{memoryMiB:2048,cpuThreads:0,diskGiB:5})).status,200);
 let imported=false;
 const importing=post('/api/persistent-vms',{name:'importing-a',iso,ram:512,cpu:1,size:1,networkId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'})
  .then(async response=>{assert.equal(response.status,200);imported=true;return response.json()});
 const events=async()=>{
  try{return (await readFile(root+'/events','utf8')).trim().split('\n').map(line=>JSON.parse(line))}
  catch(error){if(error.code==='ENOENT')return [];throw error}
 };
 for(let attempt=0;!(await events()).some(row=>row.command==='vol-upload');attempt++){
  assert.ok(attempt<500,'ISO upload started');await new Promise(resolve=>setTimeout(resolve,10));
 }
 let changed=false;
 const resource=post('/api/host/disk',{size:1}).then(response=>{changed=true;assert.equal(response.status,200);return response.json()});
 const id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 const response=await post('/api/vms/'+id+'/shutdown');
 assert.equal(response.status,200);assert.equal((await response.json()).outcome,'pending');
 assert.equal(imported,false);assert.equal(changed,false);
 assert.ok((await events()).some(row=>row.command==='shutdown'&&row.arg===id));
 assert.equal((await events()).some(row=>row.command==='host'&&row.action==='disk'),false);
 await writeFile(root+'/release','');
 assert.equal((await importing).outcome,'succeeded');
 assert.equal((await resource).outcome,'succeeded');
 const attaching=post('/api/host/attach',{id,name:'owned-disk'});
 for(let attempt=0;!(await events()).some(row=>row.command==='host'&&row.action==='attach');attempt++){
  assert.ok(attempt<500,'Attachment started');await new Promise(resolve=>setTimeout(resolve,10));
 }
 const starting=post('/api/vms/'+id+'/start');
 const unrelated=await post('/api/vms/cccccccc-cccc-4ccc-8ccc-cccccccccccc/shutdown');
 assert.equal(unrelated.status,200);
 assert.equal((await events()).some(row=>row.command==='start'&&row.arg===id),false);
 await writeFile(root+'/release-attach','');
 assert.equal((await attaching).status,200);assert.equal((await starting).status,200);
 const conflict=await post('/api/host/remove-disk',{name:'owned-disk'});
 assert.equal(conflict.status,409);assert.equal((await conflict.json()).outcome,'conflict');
});
