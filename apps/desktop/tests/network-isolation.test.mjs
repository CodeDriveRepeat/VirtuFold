import test from 'node:test';
import assert from 'node:assert/strict';
import {connect} from 'node:net';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,mkdtemp,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createNetworkDataServer} from '../scripts/network-switch.mjs';
import {localPeer,ownsSocket} from '../scripts/local-peer.mjs';
import {launchSupervisor,contact} from '../scripts/session.mjs';

const packet=Buffer.alloc(18,0x55);packet.writeUInt32BE(14);
const turn=()=>new Promise(resolve=>setImmediate(resolve));
async function network(t,options){
 const {server,disconnect}=createNetworkDataServer(options);
 t.after(async()=>{disconnect();await new Promise(resolve=>server.close(resolve));});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 return async()=>{
  const socket=connect(server.address().port,'127.0.0.1');socket.on('error',()=>{});
  await once(socket,'connect');return socket;
 };
}
function nextPacket(socket){
 return new Promise((resolve,reject)=>{
  let bytes=Buffer.alloc(0);
  const timer=setTimeout(()=>{socket.off('data',read);reject(Error('No network frame received'));},3000);
  function read(chunk){bytes=Buffer.concat([bytes,chunk]);if(bytes.length>=packet.length){clearTimeout(timer);socket.off('data',read);resolve(bytes);}}
  socket.on('data',read);
 });
}
const closed=socket=>new Promise(resolve=>socket.once('close',resolve));

test('Linux owner connections retain QEMU framing and fragmented-frame delivery',{skip:process.platform!=='linux',timeout:10000},async t=>{
 let accepted=0;
 const open=await network(t,{peerOwner:async socket=>{const owner=await localPeer(socket);if(owner)accepted++;return owner;}});
 const sender=await open(),receiver=await open();
 for(let attempt=0;accepted<2&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,5));
 assert.equal(accepted,2);await turn();
 const received=nextPacket(receiver);
 sender.write(packet.subarray(0,3));sender.write(packet.subarray(3));
 assert.deepEqual(await received,packet);
});

test('unverified Linux peers cannot send or receive frames while ownership is checked',{timeout:10000},async t=>{
 let release,attempt=0;
 const gate=new Promise(resolve=>{release=resolve;});
 const open=await network(t,{platform:'linux',peerOwner:()=>++attempt===1?true:gate});
 const owner=await open();await turn();
 const stranger=await open(),disconnected=closed(stranger);let leaked=0,delivered=0;
 stranger.on('data',chunk=>{leaked+=chunk.length;});owner.on('data',chunk=>{delivered+=chunk.length;});
 stranger.write(packet);owner.write(packet);release(false);
 await disconnected;await turn();
 assert.equal(delivered,0);assert.equal(leaked,0);
});

test('Linux ownership lookup failures close the data connection',{timeout:10000},async t=>{
 const open=await network(t,{platform:'linux',peerOwner:async()=>{throw Error('Socket ownership unavailable');}});
 const stranger=await open();await closed(stranger);
});

test('a real Linux TCP connection with a mismatched owner UID is rejected',{skip:process.platform!=='linux',timeout:10000},async t=>{
 const open=await network(t,{platform:'linux',peerOwner:async socket=>ownsSocket(await readFile('/proc/net/tcp','utf8'),socket.remotePort,socket.localPort,process.getuid()+1)});
 const stranger=await open();await closed(stranger);
});

test('non-Linux QEMU connections retain the existing data protocol',{timeout:10000},async t=>{
 const open=await network(t,{platform:'win32',peerOwner:()=>{throw Error('Linux ownership lookup must not run');}});
 const sender=await open(),receiver=await open();await turn();
 const received=nextPacket(receiver);sender.write(packet);assert.deepEqual(await received,packet);
});

test('shared network workers adopt and release their owned lock',{timeout:15000},async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'virtufold-network-worker-')),id=randomUUID();
 let started=false;
 t.after(async()=>{if(started)await contact(dir,id,'shutdown').catch(()=>{});await rm(dir,{recursive:true,force:true});});
 await launchSupervisor(dir,id,process.execPath,[{id,mode:'isolated'}],'./network-switch.mjs');started=true;
 const status=await contact(dir,id);assert.equal(status.state,'running');assert.ok(status.dataPort>0);
 const owner=JSON.parse(await readFile(path.join(dir,'running.lock','owner.json'),'utf8'));
 assert.equal(owner.kind,'worker');assert.notEqual(owner.pid,process.pid);
 await contact(dir,id,'shutdown');started=false;
 await assert.rejects(access(path.join(dir,'running.lock')),{code:'ENOENT'});
});

test('a separate Linux account cannot join the owner network',{skip:process.platform!=='linux'||process.getuid()!==0?'Requires a privileged test runner able to launch a disposable nobody process':false,timeout:10000},async t=>{
 const {server,disconnect}=createNetworkDataServer();
 t.after(async()=>{disconnect();await new Promise(resolve=>server.close(resolve));});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const program=`const socket=require('node:net').connect(${server.address().port},'127.0.0.1');const timer=setTimeout(()=>{console.error('Other account remained connected');process.exit(1);},3000);socket.on('error',()=>{});socket.on('connect',()=>socket.write(Buffer.from(${JSON.stringify([...packet])})));socket.on('close',()=>{clearTimeout(timer);console.log('rejected');});`;
 const result=await promisify(execFile)(process.execPath,['-e',program],{uid:65534,gid:65534,timeout:5000});
 assert.equal(result.stdout.trim(),'rejected');
});
