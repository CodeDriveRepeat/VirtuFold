// Actual QEMU/libslirp shared-subnet DHCP; disposable network, no user VMs.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {connect} from 'node:net';
import {once} from 'node:events';
import path from 'node:path';
import {changeNetwork,readVNets,readNetworks,ensureNetwork} from '../scripts/networks.mjs';
import {contact} from '../scripts/session.mjs';
const runtime=path.resolve(process.argv[2]||'C:/Program Files/qemu');
const binary=path.join(runtime,'qemu-system-x86_64'+(process.platform==='win32'?'.exe':''));
const root=path.resolve('test-evidence','nat-'+randomUUID());await mkdir(root,{recursive:true});
await changeNetwork(root,'vnet',{name:'Lab',cidr:'10.40.0.0/16'},[]);
const [vnet]=await readVNets(root);
await changeNetwork(root,'subnet',{name:'SharedNat',vnetId:vnet.id,cidr:'10.40.1.0/24',mode:'nat'},[]);
const [network]=await readNetworks(root);let socket;
const xid=randomBytes(4),mac=Buffer.from('525400123456','hex');
function checksum(buffer){let sum=0;for(let i=0;i<buffer.length;i+=2)sum+=(buffer[i]<<8)+(buffer[i+1]??0);while(sum>>>16)sum=(sum&65535)+(sum>>>16);return ~sum&65535;}
function packet(type,address,server){
 const bootp=Buffer.alloc(236);bootp[0]=1;bootp[1]=1;bootp[2]=6;xid.copy(bootp,4);bootp.writeUInt16BE(0x8000,10);mac.copy(bootp,28);
 const opts=[Buffer.from('63825363','hex'),Buffer.from([53,1,type]),Buffer.from([61,7,1]),mac];
 if(address)opts.push(Buffer.from([50,4]),address);if(server)opts.push(Buffer.from([54,4]),server);
 opts.push(Buffer.from([55,5,1,3,6,51,54,255]));
 const dhcp=Buffer.concat([bootp,...opts,Buffer.alloc(32)]),udp=Buffer.alloc(8);udp.writeUInt16BE(68,0);udp.writeUInt16BE(67,2);udp.writeUInt16BE(8+dhcp.length,4);
 const ip=Buffer.alloc(20);ip[0]=0x45;ip.writeUInt16BE(20+udp.length+dhcp.length,2);ip[8]=64;ip[9]=17;ip.fill(255,16,20);ip.writeUInt16BE(checksum(ip),10);
 return Buffer.concat([Buffer.alloc(6,255),mac,Buffer.from([8,0]),ip,udp,dhcp]);
}
function parse(frame){
 if(frame.length<282||frame.readUInt16BE(12)!==0x0800||frame[23]!==17)return;
 const udp=14+(frame[14]&15)*4;if(frame.readUInt16BE(udp+2)!==68)return;
 const bootp=udp+8;if(!frame.subarray(bootp+4,bootp+8).equals(xid))return;
 const options={};let offset=bootp+240;
 while(offset<frame.length){const key=frame[offset++];if(key===255)break;if(key===0)continue;const size=frame[offset++];options[key]=frame.subarray(offset,offset+size);offset+=size;}
 return {address:frame.subarray(bootp+16,bootp+20),options,mac:frame.subarray(6,12)};
}
try{
 const actual=await ensureNetwork(root,network,binary);
 socket=connect(actual.dataPort,'127.0.0.1');await once(socket,'connect');socket.on('error',()=>{});
 let buffer=Buffer.alloc(0),waiting,observe;
 socket.on('data',chunk=>{buffer=Buffer.concat([buffer,chunk]);while(buffer.length>=4){const size=buffer.readUInt32BE();if(buffer.length<size+4)break;const frame=buffer.subarray(4,size+4);buffer=buffer.subarray(size+4);observe?.(frame);const dhcp=parse(frame);if(dhcp&&waiting){waiting(dhcp);waiting=null;}}});
 function send(frame){const header=Buffer.alloc(4);header.writeUInt32BE(frame.length);socket.write(Buffer.concat([header,frame]));}
 async function exchange(frame,type){
  let timer;const response=new Promise((resolve,reject)=>{waiting=resolve;timer=setTimeout(()=>{waiting=null;reject(Error('DHCP response timed out'));},5000);});
  send(frame);
  const result=await response.finally(()=>clearTimeout(timer));assert.equal(result.options[53]?.[0],type);return result;
 }
 const offer=await exchange(packet(1),2);
 assert.deepEqual([...offer.address],[10,40,1,4]);assert.deepEqual([...offer.options[3]],[10,40,1,1]);assert.deepEqual([...offer.options[6]],[10,40,1,2]);
 const ack=await exchange(packet(3,offer.address,offer.options[54]),5);assert.deepEqual(ack.address,offer.address);
 const dns=Buffer.concat([Buffer.from('123401000001000000000000','hex'),Buffer.from([7]),Buffer.from('example'),Buffer.from([3]),Buffer.from('com'),Buffer.from([0,0,1,0,1])]);
 const udp=Buffer.alloc(8);udp.writeUInt16BE(53000,0);udp.writeUInt16BE(53,2);udp.writeUInt16BE(8+dns.length,4);
 const ip=Buffer.alloc(20);ip[0]=0x45;ip.writeUInt16BE(20+8+dns.length,2);ip[8]=64;ip[9]=17;ack.address.copy(ip,12);Buffer.from([10,40,1,2]).copy(ip,16);ip.writeUInt16BE(checksum(ip),10);
 let dnsTimer;const answered=new Promise((resolve,reject)=>{
  dnsTimer=setTimeout(()=>reject(Error('Shared NAT DNS proxy timed out')),10000);
  observe=frame=>{
   if(frame.length<54||frame.readUInt16BE(12)!==0x0800||frame[23]!==17)return;
   const offset=14+(frame[14]&15)*4;if(frame.length<offset+20||frame.readUInt16BE(offset+2)!==53000)return;
   const response=frame.subarray(offset+8);if(response.readUInt16BE(0)!==0x1234)return;
   try{assert.equal(response.readUInt16BE(2)&15,0);assert.ok(response.readUInt16BE(6)>0);resolve();}catch(error){reject(error);}
  };
 });
 send(Buffer.concat([offer.mac,mac,Buffer.from([8,0]),ip,udp,dns]));await answered.finally(()=>{clearTimeout(dnsTimer);observe=null;});
 const result={root,realQemuLibslirpGateway:true,dhcpDiscoverOfferRequestAck:true,externalDnsResolvedThroughGateway:true,gateway:'10.40.1.1',dns:'10.40.1.2',guestAddress:[...ack.address].join('.')};
 await writeFile(path.join(root,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{socket?.destroy();await contact(path.join(root,'networks',network.id),network.id,'shutdown');}
