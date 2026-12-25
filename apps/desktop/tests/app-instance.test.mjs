import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,stat,writeFile,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {once} from 'node:events';
import {fork} from 'node:child_process';
import {Readable} from 'node:stream';
import {randomUUID} from 'node:crypto';
import {sign} from '../scripts/session.mjs';
import {instanceFile,publishInstance,contactInstance,removeInstance,instanceRequest} from '../scripts/app-instance.mjs';

test('signed quit reserves shutdown admission before replying, but busy and unauthorized quits do not',async()=>{
 const descriptor={id:'virtufold-manager',generation:randomUUID(),secret:'a'.repeat(64),backend:'direct'};
 function request(backend='direct',authorized=true){
  const nonce=randomUUID(),proof=authorized?sign(descriptor,'manager-request',nonce,'quit',backend):'b'.repeat(64);
  return Object.assign(Readable.from([JSON.stringify({nonce,proof,backend})]),{method:'POST',url:'/instance/quit'});
 }
 let reserved=false,calls=0,busy=false;
 const requestQuit=()=>{calls++;if(busy)return 'Resource operation still running';reserved=true;return '';};
 assert.equal((await instanceRequest(request('direct',false),descriptor,{requestQuit})).status,403);assert.equal(calls,0);
 assert.equal((await instanceRequest(request('libvirt'),descriptor,{requestQuit})).status,409);assert.equal(calls,0);
 busy=true;assert.equal((await instanceRequest(request(),descriptor,{requestQuit})).status,409);assert.equal(reserved,false);
 busy=false;
 const reply=await instanceRequest(request(),descriptor,{requestQuit});
 assert.equal(reply.status,200);assert.equal(reserved,true,'Admission must already be reserved when HTTP can acknowledge quit');assert.equal(calls,2);
});

test('private descriptors fail closed and unauthenticated port occupants cannot accept handoff',async()=>{
 const home=await mkdtemp(path.join(tmpdir(),'virtufold-instance-'));
 try{
  await assert.rejects(instanceFile(0,home),/integer/);
  const file=await instanceFile(1422,home);
  assert.equal(await contactInstance({file,port:1422,backend:'direct'}),false);
  const descriptor=await publishInstance({file,port:1422,backend:'direct',secret:'a'.repeat(64)});
  if(process.getuid)assert.equal((await stat(file)).mode&0o777,0o600);
  let requestBody;
  await assert.rejects(contactInstance({file,port:1422,backend:'direct',request:async(_url,options)=>{requestBody=options.body;return new Response(JSON.stringify({result:{accepted:true},proof:'b'.repeat(64)}));}}),/not the authenticated/);
  assert.ok(!requestBody.includes(descriptor.secret),'The owner secret must not be sent to an occupied port');
  await assert.rejects(contactInstance({file,port:1422,backend:'direct',request:async()=>{throw Error('Network timeout');}}),/Could not authenticate/);
  const newer=await publishInstance({file,port:1422,backend:'direct',secret:'b'.repeat(64)});
  await removeInstance(file,descriptor);assert.equal(JSON.parse(await readFile(file,'utf8')).generation,newer.generation,'An older instance cannot remove the new descriptor');
  await writeFile(file,'{}');await assert.rejects(contactInstance({file,port:1422,backend:'direct'}),/Invalid application/);
  if(process.getuid){await chmod(file,0o644);await assert.rejects(contactInstance({file,port:1422,backend:'direct'}),/private/);}
 }finally{await rm(home,{recursive:true,force:true});}
});

test('real manager relaunch reopens its browser, rejects backend collisions and unauthorized quit, then removes its descriptor',{timeout:20000},async()=>{
 const home=await mkdtemp(path.join(tmpdir(),'virtufold-relaunch-'));
 const reserve=http.createServer();reserve.listen(0,'127.0.0.1');await once(reserve,'listening');const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
 const children=[];
 function launch(args=[]){
  const child=fork(new URL('../scripts/serve.mjs',import.meta.url),args,{env:{...process.env,CI:'true',VIRTUFOLD_TEST_HOME:home,VIRTUFOLD_PORT:String(port)},execArgv:['--import',new URL('./fixtures/app-instance-browser.mjs',import.meta.url).href],stdio:['ignore','pipe','pipe','ipc'],windowsHide:true});
  let stderr='';child.stderr.on('data',data=>stderr+=data);child.stderrText=()=>stderr;child.closed=once(child,'exit');children.push(child);return child;
 }
 async function exited(child){const [code]=await child.closed;return {code,error:child.stderrText()};}
 try{
  const first=launch(['--backend=direct']);await Promise.race([once(first,'message'),first.closed.then(()=>{throw Error(first.stderrText());})]);
  const file=await instanceFile(port,home),descriptor=JSON.parse(await readFile(file,'utf8'));
  const reopened=once(first,'message');const second=launch(['--backend=direct']);assert.equal((await exited(second)).code,0);assert.ok((await reopened)[0].launchUrl);
  const collision=await exited(launch(['--backend=libvirt']));
  if(process.platform==='linux')assert.match(collision.error,/already running the direct backend/);
  const base='http://127.0.0.1:'+port;
  assert.equal((await fetch(base+'/instance/open',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({nonce:descriptor.generation,backend:'direct',proof:'0'.repeat(64)})})).status,403);
  assert.equal((await fetch(base+'/api/application/quit',{method:'POST',headers:{Origin:base,'X-VirtuFold-Key':descriptor.secret,'X-VirtuFold-Token':'wrong'}})).status,403);
  const pending=http.request(base+'/api/host/reserve',{method:'POST',headers:{Origin:base,'X-VirtuFold-Key':descriptor.secret,'X-VirtuFold-Token':descriptor.secret,'Content-Type':'application/json','Content-Length':2}});
  const finished=new Promise((resolve,reject)=>{pending.once('response',response=>{response.resume();response.once('end',resolve);});pending.once('error',reject);});
  pending.write('{');await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal((await fetch(base+'/api/application/quit',{method:'POST',headers:{Origin:base,'X-VirtuFold-Key':descriptor.secret,'X-VirtuFold-Token':descriptor.secret}})).status,409);
  const busyQuit=await exited(launch(['--backend=direct','--quit']));assert.notEqual(busyQuit.code,0);assert.match(busyQuit.error,/resource operation is still running/);
  pending.end('}');await finished;
  assert.equal((await fetch(base+'/api/application/quit',{method:'POST',headers:{Origin:base,'X-VirtuFold-Key':descriptor.secret,'X-VirtuFold-Token':descriptor.secret}})).status,200);
  assert.equal((await first.closed)[0],0);await assert.rejects(readFile(file),{code:'ENOENT'});
  const replacement=launch(['--backend=direct']);await once(replacement,'message');
  assert.equal((await exited(launch(['--backend=direct','--quit']))).code,0);assert.equal((await replacement.closed)[0],0);
 }finally{
  for(const child of children)if(child.exitCode===null&&child.signalCode===null)child.kill();
  await Promise.all(children.map(child=>child.closed));await rm(home,{recursive:true,force:true});
 }
});

test('an unrelated listener with no private descriptor is not opened as VirtuFold',{timeout:10000},async()=>{
 const home=await mkdtemp(path.join(tmpdir(),'virtufold-port-collision-'));
 const server=http.createServer((_req,res)=>res.end('{}'));server.listen(0,'127.0.0.1');await once(server,'listening');
 const port=server.address().port;
 try{
  const child=fork(new URL('../scripts/serve.mjs',import.meta.url),['--backend=direct'],{env:{...process.env,CI:'true',VIRTUFOLD_TEST_HOME:home,VIRTUFOLD_PORT:String(port)},execArgv:['--import',new URL('./fixtures/app-instance-browser.mjs',import.meta.url).href],stdio:['ignore','ignore','pipe','ipc']});
  let error='',opened=false;child.stderr.on('data',data=>error+=data);child.on('message',()=>opened=true);
  const [code]=await once(child,'exit');assert.notEqual(code,0);assert.equal(opened,false);assert.match(error,/already occupied.*No authenticated VirtuFold manager/);
 }finally{await new Promise(resolve=>server.close(resolve));await rm(home,{recursive:true,force:true});}
});
