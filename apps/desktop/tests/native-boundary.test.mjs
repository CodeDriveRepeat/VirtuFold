import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
test('native HTTP preserves launch-key, Origin and mutation-token boundaries',{timeout:15000,skip:!['win32','darwin'].includes(process.platform)?'Native authorization is specific to Windows/macOS':false},async()=>{
 const home=await mkdtemp(path.join(tmpdir(),'virtufold-native-boundary-'));
 const port=30000+Math.floor(Math.random()*20000),base='http://127.0.0.1:'+port;
 const child=fork(new URL('../scripts/serve.mjs',import.meta.url),[],{env:{...process.env,VIRTUFOLD_PORT:String(port),VIRTUFOLD_TEST_HOME:home},execArgv:['--import',new URL('./fixtures/native-browser.mjs',import.meta.url).href],stdio:['ignore','ignore','pipe','ipc'],windowsHide:true});
 const closed=once(child,'exit');let stderr='';child.stderr.on('data',data=>stderr+=data);
 try{
  const [{launchUrl}]=await Promise.race([once(child,'message'),closed.then(()=>{throw Error(stderr||'Service exited before browser handoff');})]);
  const key=new URL(launchUrl).hash.slice(1);assert.match(key,/^[a-f0-9]{64}$/);
  const ui=await fetch(base);assert.equal(ui.status,200);assert.equal(ui.headers.get('x-frame-options'),'DENY');assert.match(ui.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  for(const headers of [{},{'X-VirtuFold-Key':'incorrect'},{'X-VirtuFold-Key':key,Origin:'https://example.invalid'},{'X-VirtuFold-Key':key,'Sec-Fetch-Site':'cross-site'}])assert.equal((await fetch(base+'/api/session',{headers})).status,403);
  const badHost=await new Promise((resolve,reject)=>{const request=http.get(base+'/api/session',{headers:{Host:'attacker.invalid','X-VirtuFold-Key':key}},response=>{response.resume();resolve(response.statusCode);});request.on('error',reject);});assert.equal(badHost,403);
  const headers={'X-VirtuFold-Key':key};const sessionResponse=await fetch(base+'/api/session',{headers});assert.equal(sessionResponse.headers.get('X-VirtuFold-Replay'),'native-resources-v1');const session=await sessionResponse.json();assert.equal(session.token,key);
  for(const denied of [{...headers,Origin:base},{...headers,Origin:base,'X-VirtuFold-Token':'incorrect'},{...headers,'X-VirtuFold-Token':session.token}])assert.equal((await fetch(base+'/api/os-library/download',{method:'POST',headers:denied,body:'{"id":"ubuntu"}'})).status,403);
  assert.equal((await fetch(base+'/api/iso-chooser/remember',{method:'POST',headers:{...headers,Origin:base},body:'{}'})).status,403);
  const library=await fetch(base+'/api/os-library',{headers}).then(r=>r.json());assert.equal(library.directory,path.join(home,'Downloads','VirtuFold','ISOs'));assert.deepEqual(library.downloads,[]);
  const requestId=randomUUID(),body=JSON.stringify({name:'ReplayNetwork',cidr:'10.211.0.0/16'});
  const change={method:'POST',headers:{...headers,Origin:base,'X-VirtuFold-Token':key,'X-VirtuFold-Request':requestId,'Content-Type':'application/json'},body};
  assert.equal((await fetch(base+'/api/host/vnet',{...change,headers:{...change.headers,'X-VirtuFold-Token':'wrong'}})).status,403);
  // An unauthorized attempt cannot reserve an identity or retrieve its result.
  assert.equal((await fetch(base+'/api/host/vnet',{...change,headers:{...change.headers,'X-VirtuFold-Key':'wrong'}})).status,403);
  const [first,retry]=await Promise.all([fetch(base+'/api/host/vnet',change),fetch(base+'/api/host/vnet',change)]);
  assert.equal(first.status,200);assert.equal(retry.status,200);assert.deepEqual(await first.json(),await retry.json());
  assert.equal((await fetch(base+'/api/host/vnet',{...change,body:JSON.stringify({name:'OtherNetwork',cidr:'10.212.0.0/16'})})).status,409);
 }finally{if(child.exitCode===null&&child.signalCode===null)child.kill();await closed;await rm(home,{recursive:true,force:true});}
});
