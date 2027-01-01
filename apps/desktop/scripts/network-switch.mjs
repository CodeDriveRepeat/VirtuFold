// QEMU socket backend framing: a four-byte BE length followed by an Ethernet frame.
// One detached process per shared network survives manager restarts.
import {createServer} from 'node:net';
import {once} from 'node:events';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {line,sign,verify} from './session.mjs';
import {startGateway} from './network-gateway.mjs';
import {windowsBridgeStatus} from './windows-bridge.mjs';
import {localPeer} from './local-peer.mjs';
import {adoptOwnedLock,releaseOwnedLock} from './owned-lock.mjs';

export function createNetworkDataServer({platform=process.platform,peerOwner=localPeer,accessVlan=false}={}){
 const peers=new Set(),connections=new Set();
 let closing=false;
 const server=createServer(async socket=>{
  socket.on('error',()=>socket.destroy());
  if(closing||connections.size>=64){socket.destroy();return;}
  connections.add(socket);
  socket.on('close',()=>{connections.delete(socket);peers.delete(socket);});
  // QEMU speaks raw Ethernet framing, so validate its Linux socket owner before
  // reading or relaying any bytes. Loopback alone does not isolate local users.
  socket.pause();
  socket.setTimeout(3000,()=>socket.destroy());
  try{
   if(platform==='linux'&&!(await peerOwner(socket))){socket.destroy();return;}
  }catch{socket.destroy();return;}
  if(closing||socket.destroyed)return;
  socket.setTimeout(0);
  peers.add(socket);let buffer=Buffer.alloc(0);
  socket.on('data',chunk=>{
   buffer=Buffer.concat([buffer,chunk]);
   while(buffer.length>=4){
    const size=buffer.readUInt32BE();
    if(size<14||size>65536){socket.destroy();return;}
    if(buffer.length<size+4)break;
    const packet=buffer.subarray(0,size+4);buffer=buffer.subarray(size+4);
    // Access ports accept untagged Ethernet; each VLAN has its own switch.
    if(accessVlan&&[0x8100,0x88a8,0x9100].includes(packet.readUInt16BE(16)))continue;
    for(const peer of peers){
     if(peer===socket)continue;
     if(peer.writableLength>1024*1024){peer.destroy();continue;}
     peer.write(packet);
    }
   }
   if(buffer.length>65540)socket.destroy();
  });
  socket.resume();
 });
 return {server,disconnect(){closing=true;for(const socket of connections)socket.destroy();}};
}

process.once('message',async({dir,id,generation,binary,args,lockToken})=>{
 let gateway;const network=args?.[0];
 const lock=path.join(dir,'running.lock');
 const file=path.join(lock,'session.json');
 const session={id,generation,secret:randomBytes(32).toString('hex')};
 const {server:data,disconnect}=createNetworkDataServer({accessVlan:network?.mode==='vlan'});
 const control=createServer(async socket=>{
  socket.on('error',()=>socket.destroy());socket.setEncoding('utf8');socket.setTimeout(3000,()=>socket.destroy());
  try{
   const nonce=randomUUID();socket.write(JSON.stringify({nonce,proof:sign(session,'hello',nonce)})+'\n');
   const {action,request,proof}=await line(socket);verify(proof,sign(session,'control',nonce,request,action));
   let result;
   if(action==='status'){const error=gateway?.error();result={state:error?'error':'running',dataPort:session.dataPort,...(network?.mode==='vlan'?{vlan:network.vlan}:{}),...(network?.mode==='bridged'?{bridgeAdapterId:network.bridgeAdapterId}:{}),...(error?{error}:{})};}
   else if(action==='shutdown'){
    await gateway?.stop();
    disconnect();
    await new Promise(resolve=>data.close(resolve));control.close();
    await releaseOwnedLock(lock,lockToken);result={accepted:true};
   }else result={outcome:'unsupported',error:'Unavailable network action'};
   socket.end(JSON.stringify({result,proof:sign(session,'result',nonce,request,result)})+'\n');
  }catch{socket.destroy();}
 });
 control.maxConnections=16;
 try{
  await adoptOwnedLock(lock,lockToken);
  data.listen(0,'127.0.0.1');await once(data,'listening');session.dataPort=data.address().port;
  if(network?.mode==='bridged'){
   const bridge=await windowsBridgeStatus(binary),adapter=bridge.adapters.find(item=>item.id===network.bridgeAdapterId&&item.available);
   if(!adapter)throw Error('The configured TAP bridge is unavailable. '+bridge.reason);
   gateway=await startGateway(binary,{...network,bridgeAdapterName:adapter.name},session.dataPort,id);
  }else if(network?.mode==='nat')gateway=await startGateway(binary,network,session.dataPort,id);
  control.listen(0,'127.0.0.1');await once(control,'listening');session.port=control.address().port;
  await writeFile(file,JSON.stringify(session),{flag:'wx',mode:0o600});
  process.send?.({ready:true});
 }catch(error){
  await gateway?.abort();
  disconnect();
  data.close();control.close();await releaseOwnedLock(lock,lockToken).catch(()=>{});
  process.send?.({error:error.message});
 }
});
