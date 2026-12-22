// QEMU socket backend framing: a four-byte BE length followed by an Ethernet frame.
// One detached process per shared network survives manager restarts.
import {createServer} from 'node:net';
import {once} from 'node:events';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile,unlink,rmdir} from 'node:fs/promises';
import path from 'node:path';
import {line,sign,verify} from './session.mjs';
import {startGateway} from './network-gateway.mjs';
import {windowsBridgeStatus} from './windows-bridge.mjs';

process.once('message',async({dir,id,generation,binary,args})=>{
 let gateway;const network=args?.[0];
 const peers=new Set(),lock=path.join(dir,'running.lock');
 const file=path.join(lock,'session.json');
 const session={id,generation,secret:randomBytes(32).toString('hex')};
 const data=createServer(socket=>{
  if(peers.size>=64){socket.destroy();return;}
  peers.add(socket);let buffer=Buffer.alloc(0);
  socket.on('error',()=>socket.destroy());socket.on('close',()=>peers.delete(socket));
  socket.on('data',chunk=>{
   buffer=Buffer.concat([buffer,chunk]);
   while(buffer.length>=4){
    const size=buffer.readUInt32BE();
    if(size<14||size>65536){socket.destroy();return;}
    if(buffer.length<size+4)break;
    const packet=buffer.subarray(0,size+4);buffer=buffer.subarray(size+4);
    for(const peer of peers){
     if(peer===socket)continue;
     if(peer.writableLength>1024*1024){peer.destroy();continue;}
     peer.write(packet);
    }
   }
   if(buffer.length>65540)socket.destroy();
  });
 });
 const control=createServer(async socket=>{
  socket.on('error',()=>socket.destroy());socket.setEncoding('utf8');socket.setTimeout(3000,()=>socket.destroy());
  try{
   const nonce=randomUUID();socket.write(JSON.stringify({nonce,proof:sign(session,'hello',nonce)})+'\n');
   const {action,request,proof}=await line(socket);verify(proof,sign(session,'control',nonce,request,action));
   let result;
   if(action==='status'){const error=gateway?.error();result={state:error?'error':'running',dataPort:session.dataPort,...(network?.mode==='bridged'?{bridgeAdapterId:network.bridgeAdapterId}:{}),...(error?{error}:{})};}
   else if(action==='shutdown'){
    await gateway?.stop();
    for(const peer of peers)peer.destroy();
    await new Promise(resolve=>data.close(resolve));control.close();
    await unlink(file);await rmdir(lock);result={accepted:true};
   }else result={outcome:'unsupported',error:'Unavailable network action'};
   socket.end(JSON.stringify({result,proof:sign(session,'result',nonce,request,result)})+'\n');
  }catch{socket.destroy();}
 });
 control.maxConnections=16;
 try{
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
  for(const peer of peers)peer.destroy();
  data.close();control.close();await unlink(file).catch(()=>{});await rmdir(lock).catch(()=>{});
  process.send?.({error:error.message});
 }
});
