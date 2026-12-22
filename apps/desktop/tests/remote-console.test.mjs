import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createServer} from 'node:http';
import {createServer as tcpServer} from 'node:net';
import {once} from 'node:events';
import WebSocket from 'ws';
import {RemoteConsoles} from '../scripts/remote-console.mjs';
const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',owner='a'.repeat(64);
function request(origin,id,operation,key=owner){const req=Readable.from(['{}']);Object.assign(req,{method:'POST',url:`/api/console/${id}/${operation}`,headers:{origin,host:new URL(origin).host,'x-virtufold-key':key,'x-virtufold-token':key}});return req;}
test('console links expire, stay VM-scoped, reject management access and require the same VM generation',async()=>{
 let now=1000,generation='first';const origin='http://127.0.0.1:1422';
 const service=new RemoteConsoles({origin,ownerKey:owner,now:()=>now,describe:async vm=>({id:vm,generation,host:'127.0.0.1',port:5900,password:'fixture'})});
 try{
  const share=await service.request(request(origin,id,'share')),key=new URL(share.url).hash.slice(1);
  assert.equal(service.viewerAccess(`/api/console/${id}/connect`,key),true);
  for(const path of ['/api/session','/api/persistent-vms',`/api/console/${id}/share`,`/api/console/${other}/connect`])assert.equal(service.viewerAccess(path,key),false);
  await assert.rejects(service.request(request(origin,id,'share',key)),/authorization/);
  const bad=request(origin,id,'connect');bad.headers.origin='https://example.invalid';await assert.rejects(service.request(bad),/authorization/);
  assert.ok((await service.request(request(origin,id,'connect',key))).password);
  generation='second';await assert.rejects(service.request(request(origin,id,'connect',key)),/earlier VM launch/);generation='first';
  await service.request(request(origin,id,'revoke'));assert.equal(service.viewerAccess(`/api/console/${id}/connect`,key),false);
  const expiring=await service.request(request(origin,id,'share'));now+=15*60*1000+1;assert.equal(service.viewerAccess(`/api/console/${id}/connect`,new URL(expiring.url).hash.slice(1)),false);
 }finally{service.close();}
});
test('WebSocket console requires a one-use ticket and valid Origin, transports bytes and revokes active viewers',{timeout:10000},async()=>{
 const backend=tcpServer(socket=>{socket.on('error',()=>{});socket.write('RFB fixture');socket.on('data',bytes=>socket.write(bytes));});backend.listen(0,'127.0.0.1');await once(backend,'listening');
 const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 const service=new RemoteConsoles({origin,ownerKey:owner,describe:async vm=>({id:vm,generation:'owned',host:'127.0.0.1',port:backend.address().port,password:'fixture'})});service.attach(server);
 const denied=url=>new Promise(resolve=>{const socket=new WebSocket(url,{origin});socket.on('unexpected-response',(_,response)=>{response.resume();resolve(response.statusCode);socket.terminate();});socket.on('error',()=>{});});
 let client;
 try{
  const share=await service.request(request(origin,id,'share')),key=new URL(share.url).hash.slice(1),ticket=await service.request(request(origin,id,'connect',key));
  const url=origin.replace('http:','ws:')+ticket.socket;
  client=new WebSocket(url,{origin});const greeting=once(client,'message');await once(client,'open');assert.equal((await greeting)[0].toString(),'RFB fixture');
  const echo=once(client,'message');client.send(Buffer.from('keyboard-input'));assert.equal((await echo)[0].toString(),'keyboard-input');
  assert.equal(await denied(url),403,'Ticket replay must fail');
  const closed=once(client,'close');await service.request(request(origin,id,'revoke'));await closed;
  const wrong=await service.request(request(origin,id,'connect'));const rejected=new WebSocket(origin.replace('http:','ws:')+wrong.socket,{origin:'https://example.invalid'});const rejectedStatus=new Promise(resolve=>rejected.on('unexpected-response',(_,response)=>{response.resume();resolve(response.statusCode);rejected.terminate();}));rejected.on('error',()=>{});assert.equal(await rejectedStatus,403);
 }finally{client?.terminate();service.close();await new Promise(resolve=>server.close(resolve));await new Promise(resolve=>backend.close(resolve));}
});
test('revocation while the owned endpoint is being checked cannot issue a new viewer ticket',async()=>{
 let release,waiting=false,hold=false;const blocked=new Promise(resolve=>release=resolve),origin='http://127.0.0.1:1422';
 const service=new RemoteConsoles({origin,ownerKey:owner,describe:async vm=>{if(hold){waiting=true;await blocked;}return {id:vm,generation:'owned',host:'127.0.0.1',port:5900,password:'fixture'};}});
 try{
  const share=await service.request(request(origin,id,'share')),key=new URL(share.url).hash.slice(1);hold=true;
  const pending=service.request(request(origin,id,'connect',key));await new Promise(resolve=>setImmediate(resolve));assert.equal(waiting,true);
  await service.request(request(origin,id,'revoke'));release();await assert.rejects(pending,/revoked/);assert.equal(service.tickets.size,0);
 }finally{release();service.close();}
});

test('private libvirt transport requires an installed broker and needs no exposed VNC endpoint',async()=>{
 const origin='http://127.0.0.1:1422',describe=async id=>({id,generation:'process-start',transport:'libvirt',password:''});
 const denied=new RemoteConsoles({origin,ownerKey:owner,describe});
 try{await assert.rejects(denied.request(request(origin,id,'connect')),/Invalid owned/);}finally{denied.close();}
 const service=new RemoteConsoles({origin,ownerKey:owner,describe,connectEndpoint:async()=>{throw Error('fixture not used');}});
 try{const result=await service.request(request(origin,id,'connect'));assert.equal(result.password,'');assert.match(result.socket,/ticket=/);}finally{service.close();}
});
