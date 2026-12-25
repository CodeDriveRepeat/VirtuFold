import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,mkdir,writeFile,readFile,rm,lstat,symlink,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {acquireOwnedLock,releaseOwnedLock,recoverOwnedLock,staleOwner,hostBootIdentity,linuxProcessStart} from '../scripts/owned-lock.mjs';
import {withNicRegistry} from '../scripts/nics.mjs';
import {ensureNetwork,changeNetwork,readVNets} from '../scripts/networks.mjs';
import {contact} from '../scripts/session.mjs';
const supported=['linux','win32'].includes(process.platform);
const oldBoot=boot=>boot.slice(0,6)+randomUUID();
async function directory(t){const root=await mkdtemp(path.join(tmpdir(),'virtufold-recovery-'));t.after(()=>rm(root,{recursive:true,force:true}));return root;}
const record=(extra={})=>({version:1,token:randomUUID(),kind:'mutation',host:'linux:'+ '1'.repeat(32),boot:'linux:11111111-1111-1111-1111-111111111111',pid:123,start:'100',...extra});

test('ownership decisions distinguish boot changes, PID reuse, ambiguous workers and failed lookups',async()=>{
 const options={host:async()=> 'linux:'+'1'.repeat(32),boot:async()=> 'linux:11111111-1111-1111-1111-111111111111',processStart:async()=> '100'};
 assert.equal(await staleOwner(record(),options),false);
 assert.equal(await staleOwner(record(),{...options,processStart:async()=>null}),true);
 assert.equal(await staleOwner(record(),{...options,processStart:async()=> '101'}),true);
 assert.equal(await staleOwner(record({kind:'worker'}),{...options,processStart:async()=>null}),false);
 assert.equal(await staleOwner(record({kind:'worker',boot:'linux:22222222-2222-2222-2222-222222222222'}),options),true);
 assert.equal(await staleOwner(record(),{...options,boot:async()=>null}),false);
 assert.equal(await staleOwner(record({boot:null}),options),false);
 assert.equal(await staleOwner(record(),{...options,processStart:async()=>{throw Error('Access denied');}}),false);
 assert.equal(await staleOwner({version:0},options),false);
 assert.equal(await staleOwner(record({boot:'corrupted'}),options),false);
 assert.equal(await staleOwner(record({host:'linux:'+'2'.repeat(32)}),options),false);
 assert.equal(await staleOwner(record(),{...options,host:async()=>null}),false);
 assert.equal(await staleOwner(record({host:'win32:11111111-1111-1111-1111-111111111111',boot:'win32:22222222-2222-2222-2222-222222222222',start:'638000000000000000'}),{host:async()=> 'win32:11111111-1111-1111-1111-111111111111',boot:async()=> 'win32:22222222-2222-2222-2222-222222222222',processStart:async()=> '638000000000000001'}),true);
});

test('Linux process birth parser accepts spaces and parentheses in process names',()=>{
 const fields=['S',...Array(18).fill('0'),'912345',...Array(5).fill('0')];
 assert.equal(linuxProcessStart('123 (name with ) brackets) '+fields.join(' ')),'912345');
 assert.throws(()=>linuxProcessStart('broken'),/process start/);
});

test('a live holder and changed ownership cannot be reclaimed or released',async t=>{
 const root=await directory(t),lock=path.join(root,'lock');
 const lease=await acquireOwnedLock(lock);
 assert.equal(await recoverOwnedLock(lock),false);
 await assert.rejects(acquireOwnedLock(lock),{code:'EEXIST'});
 await assert.rejects(releaseOwnedLock(lock,randomUUID()),/ownership changed/);
 assert.equal(JSON.parse(await readFile(path.join(lock,'owner.json'),'utf8')).token,lease.token);
 await releaseOwnedLock(lock,lease.token);
 await assert.rejects(lstat(lock),{code:'ENOENT'});
});

test('a killed manager registry mutation is recovered without changing registry data',{skip:!supported},async t=>{
 const root=await directory(t),lock=path.join(root,'.nics.lock');
 await writeFile(path.join(root,'nics.json'),'preserved registry');
 const module=new URL('../scripts/owned-lock.mjs',import.meta.url).href;
 const child=spawn(process.execPath,['--input-type=module','-e',`import {acquireOwnedLock} from ${JSON.stringify(module)}; await acquireOwnedLock(${JSON.stringify(lock)});process.send('held');setInterval(()=>{},1000);`],{stdio:['ignore','pipe','pipe','ipc']});
 t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');});
 const ready=await Promise.race([once(child,'message'),once(child,'exit').then(()=>{throw Error('Lock holder exited before acquiring lock');})]);
 assert.equal(ready[0],'held');
 await assert.rejects(withNicRegistry(root,()=>assert.fail('live mutation entered')),error=>error.outcome==='conflict');
 const exited=once(child,'exit');child.kill('SIGKILL');await exited;
 await withNicRegistry(root,async()=>assert.equal(await readFile(path.join(root,'nics.json'),'utf8'),'preserved registry'));
 await assert.rejects(lstat(lock),{code:'ENOENT'});
});

test('old-boot VM, switch and TPM locks recover while adjacent persistent state is retained',{skip:!supported},async t=>{
 const root=await directory(t);assert.ok(await hostBootIdentity(),'host identity required for recovery acceptance');
 for(const name of ['running.lock','network.lock','tpm.active']){
  const lock=path.join(root,name);const lease=await acquireOwnedLock(lock,'worker');
  const owner=JSON.parse(await readFile(path.join(lock,'owner.json'),'utf8'));owner.boot=oldBoot(owner.boot);
  await writeFile(path.join(lock,'owner.json'),JSON.stringify(owner));
  await writeFile(path.join(lock,'session.json'),'old private session');
  await writeFile(path.join(root,name+'.state'),'original guest state');
  assert.equal(await recoverOwnedLock(lock),true);
  assert.equal(await readFile(path.join(root,name+'.state'),'utf8'),'original guest state');
  const fresh=await acquireOwnedLock(lock,'worker');assert.notEqual(fresh.token,lease.token);
  await assert.rejects(releaseOwnedLock(lock,lease.token),/ownership changed/);
  await releaseOwnedLock(lock,fresh.token);
 }
});

test('concurrent recovery cannot retire a replacement lock',{skip:!supported},async t=>{
 const root=await directory(t),lock=path.join(root,'running.lock');
 await acquireOwnedLock(lock,'worker');
 const owner=JSON.parse(await readFile(path.join(lock,'owner.json'),'utf8'));owner.boot=oldBoot(owner.boot);await writeFile(path.join(lock,'owner.json'),JSON.stringify(owner));
 const results=await Promise.allSettled(Array.from({length:8},()=>acquireOwnedLock(lock,'worker')));
 const winners=results.filter(result=>result.status==='fulfilled');assert.equal(winners.length,1);
 for(const result of results.filter(result=>result.status==='rejected'))assert.equal(result.reason.code,'EEXIST');
 assert.equal(await recoverOwnedLock(lock),false);
 assert.equal(JSON.parse(await readFile(path.join(lock,'owner.json'),'utf8')).token,winners[0].value.token);
 await releaseOwnedLock(lock,winners[0].value.token);
});

test('an old-boot shared switch can restart and a registry lock can recover before editing',{skip:!supported,timeout:30000},async t=>{
 const root=await directory(t),id=randomUUID(),dir=path.join(root,'networks',id),lock=path.join(dir,'running.lock');
 await mkdir(dir,{recursive:true});
 let running=false;t.after(async()=>{if(running)await contact(dir,id,'shutdown').catch(()=>{});});
 const old=await acquireOwnedLock(lock,'worker');await writeFile(path.join(lock,'owner.json'),JSON.stringify({...old,boot:oldBoot(old.boot)}));
 const status=await ensureNetwork(root,{id,name:'Recovered',mode:'isolated'},process.execPath);running=true;
 assert.ok(status.dataPort>0);await contact(dir,id,'shutdown');running=false;
 const registryLock=path.join(root,'.networks.lock'),mutation=await acquireOwnedLock(registryLock);
 await writeFile(path.join(registryLock,'owner.json'),JSON.stringify({...mutation,boot:oldBoot(mutation.boot)}));
 await changeNetwork(root,'vnet',{name:'Recovered',cidr:'10.55.0.0/16'},[]);
 assert.equal((await readVNets(root))[0].name,'Recovered');
});

test('abandoned publication and retirement metadata cannot block a fresh acquisition',{skip:!supported},async t=>{
 const root=await directory(t),lock=path.join(root,'running.lock');
 const token=randomUUID(),retired=path.join(root,'.running.lock.retired-'+token),staging=path.join(root,'.running.lock.creating-'+randomUUID());
 await mkdir(retired);await writeFile(path.join(retired,'owner.json'),JSON.stringify(record({token})));await mkdir(staging);
 const lease=await acquireOwnedLock(lock);
 await assert.rejects(lstat(staging),{code:'ENOENT'});await assert.rejects(lstat(retired),{code:'ENOENT'});
 await releaseOwnedLock(lock,lease.token);
});

test('legacy, corrupt and unexpected-content locks stay intact; missing parents are harmless',async t=>{
 const root=await directory(t),lock=path.join(root,'lock');
 assert.equal(await recoverOwnedLock(path.join(root,'missing','running.lock')),false);
 await mkdir(lock);assert.equal(await recoverOwnedLock(lock),false);await assert.rejects(acquireOwnedLock(lock),{code:'EEXIST'});
 await writeFile(path.join(lock,'owner.json'),'invalid');assert.equal(await recoverOwnedLock(lock),false);
 await rm(lock,{recursive:true});
 const lease=await acquireOwnedLock(lock);await writeFile(path.join(lock,'important-disk'),'do not delete');
 await assert.rejects(releaseOwnedLock(lock,lease.token),/Unexpected/);
 assert.equal(await readFile(path.join(lock,'important-disk'),'utf8'),'do not delete');
});

test('a lock symlink cannot redirect recovery or cleanup',{skip:process.platform!=='linux'},async t=>{
 const root=await directory(t),target=path.join(root,'state'),lock=path.join(root,'lock');await mkdir(target);
 await writeFile(path.join(target,'disk'),'preserve');await symlink(target,lock);
 assert.equal(await recoverOwnedLock(lock),false);await assert.rejects(acquireOwnedLock(lock),{code:'EEXIST'});
 assert.equal(await readFile(path.join(target,'disk'),'utf8'),'preserve');
});

test('cleanup at a missing resource path preserves a relocated restore lock',async t=>{
 const root=await directory(t),dir=path.join(root,'vm'),recovery=path.join(root,'before-restore');
 await mkdir(dir);const lease=await acquireOwnedLock(path.join(dir,'running.lock'));
 await rename(dir,recovery);
 await releaseOwnedLock(path.join(dir,'running.lock'),lease.token);
 assert.equal(JSON.parse(await readFile(path.join(recovery,'running.lock','owner.json'),'utf8')).token,lease.token);
});
