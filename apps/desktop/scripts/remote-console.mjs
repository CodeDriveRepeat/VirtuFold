import {randomBytes} from 'node:crypto';
import {connect} from 'node:net';
import {WebSocketServer,createWebSocketStream} from 'ws';
import {operationError} from './capabilities.mjs';
const idPattern='[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}';
const route=new RegExp('^/api/console/('+idPattern+')/(connect|share|revoke)$');
const socketRoute=new RegExp('^/api/console/('+idPattern+')/socket$');
const secret=()=>randomBytes(32).toString('hex');
export class RemoteConsoles {
 shares=new Map();tickets=new Map();connections=new Set();
 constructor({origin,ownerKey,describe,connectEndpoint,sshPrerequisite,now=Date.now}){Object.assign(this,{origin,ownerKey,describe,connectEndpoint,sshPrerequisite,now});this.websockets=new WebSocketServer({noServer:true,maxPayload:1024*1024,perMessageDeflate:false});}
 prune(){const now=this.now();for(const [key,value] of this.shares)if(value.expires<=now)this.shares.delete(key);for(const [key,value] of this.tickets)if(value.expires<=now)this.tickets.delete(key);}
 viewerAccess(url,key){this.prune();const match=url?.match(route);const share=this.shares.get(key);return Boolean(match&&match[2]==='connect'&&share?.id===match[1]);}
 async endpoint(id,share){
  const endpoint=await this.describe(id);
  if(endpoint.id!==id||!endpoint.generation||typeof endpoint.password!=='string'||(endpoint.transport==='libvirt'?(!this.connectEndpoint||endpoint.password!==''):(endpoint.host!=='127.0.0.1'||!Number.isInteger(endpoint.port)||endpoint.port<1024||endpoint.port>65535||!endpoint.password)))throw Error('Invalid owned console endpoint');
  if(share&&share.generation!==endpoint.generation)throw operationError('denied','This viewing link belongs to an earlier VM launch. Ask the owner for a new link.');
  return endpoint;
 }
 async request(req){
  const match=req.url?.match(route);if(!match)return null;
  if(req.method!=='POST')throw operationError('unsupported','Console operations require POST.');
  const key=req.headers['x-virtufold-key'],owner=key===this.ownerKey;
  if(req.headers.origin!==this.origin||req.headers.host!==new URL(this.origin).host||req.headers['x-virtufold-token']!==key||(!owner&&!this.viewerAccess(req.url,key)))throw operationError('denied','Invalid console authorization.');
  let bytes=0;for await(const chunk of req){bytes+=Buffer.byteLength(chunk);if(bytes>1024)throw Error('Console request too large');}
  this.prune();const [,id,action]=match;
  if(action==='revoke'){
   if(!owner)throw operationError('denied','Only the VM owner can revoke viewing links.');
   for(const [token,share] of this.shares)if(share.id===id)this.shares.delete(token);
   for(const [token,ticket] of this.tickets)if(ticket.id===id)this.tickets.delete(token);
   for(const connection of this.connections)if(connection.id===id&&connection.shared)connection.socket.close(1000,'Viewing access revoked');
   return {revoked:true};
  }
  const share=owner?undefined:this.shares.get(key);
  const endpoint=await this.endpoint(id,share);
  if(!owner&&(this.shares.get(key)!==share||share.expires<=this.now()))throw operationError('denied','Viewing access expired or was revoked.');
  if(action==='share'){
   if(!owner)throw operationError('denied','Only the VM owner can create viewing links.');
   if(this.shares.size>=128)throw operationError('conflict','Too many active viewing links. Revoke unused links first.');
   const token=secret(),expires=this.now()+15*60*1000;this.shares.set(token,{id,generation:endpoint.generation,expires});
   return {url:this.origin+'/console/'+id+'#'+token,expires,port:Number(new URL(this.origin).port),sshPrerequisite:this.sshPrerequisite,scope:'Console keyboard and mouse only; no VirtuFold lifecycle, configuration or deletion API access.'};
  }
  if(this.tickets.size>=128)throw operationError('conflict','Too many pending console connections. Retry shortly.');
  const token=secret(),expires=Math.min(this.now()+30000,owner?Infinity:this.shares.get(key).expires);
  this.tickets.set(token,{id,generation:endpoint.generation,expires,shareKey:owner?null:key});
  return {socket:'/api/console/'+id+'/socket?ticket='+token,password:endpoint.password};
 }
 attach(server){server.on('upgrade',(req,socket,head)=>{void this.upgrade(req,socket,head);});}
 async upgrade(req,socket,head){
  socket.on('error',()=>socket.destroy());
  const deny=()=>{if(!socket.destroyed&&!socket.writableEnded)socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');};
  try{
   const url=new URL(req.url,this.origin);if(url.pathname==='/api/shell/socket')return;
   this.prune();const match=url.pathname.match(socketRoute),key=url.searchParams.get('ticket'),ticket=this.tickets.get(key);
   if(req.headers.origin!==this.origin||req.headers.host!==new URL(this.origin).host||!match||!ticket||ticket.id!==match[1]||this.connections.size>=16)return deny();
   this.tickets.delete(key);
   const share=ticket.shareKey?this.shares.get(ticket.shareKey):undefined;
   if(ticket.shareKey&&!share)return deny();
   const endpoint=await this.endpoint(ticket.id,share);if(endpoint.generation!==ticket.generation||ticket.expires<=this.now()||(ticket.shareKey&&(this.shares.get(ticket.shareKey)!==share||share.expires<=this.now())))return deny();
   this.websockets.handleUpgrade(req,socket,head,websocket=>{
    const remote=endpoint.transport==='libvirt'?null:connect({host:'127.0.0.1',port:endpoint.port});remote?.setTimeout(15000,()=>remote.destroy());
    const stream=createWebSocketStream(websocket,{highWaterMark:65536});
    const connection={id:ticket.id,shared:Boolean(ticket.shareKey),socket:websocket};this.connections.add(connection);
    let broker;const finish=()=>{this.connections.delete(connection);remote?.destroy();broker?.destroy();stream.destroy();};
    websocket.once('close',finish);stream.on('error',finish);remote?.on('error',()=>websocket.close(1011,'Console connection closed'));remote?.once('close',()=>websocket.close(1000,'VM console closed'));
    remote?.once('connect',()=>{remote.setTimeout(0);remote.pipe(stream).pipe(remote);});
    if(!remote)void this.connectEndpoint(endpoint).then(connection=>{broker=connection;if(websocket.readyState!==1){broker.destroy();return;}broker.on('error',()=>websocket.close(1011,'Console connection closed'));broker.once('close',()=>websocket.close(1000,'VM console closed'));broker.pipe(stream).pipe(broker);}).catch(()=>websocket.close(1011,'Libvirt graphics connection failed'));
    if(share){const timer=setTimeout(()=>websocket.close(1000,'Viewing link expired'),Math.max(1,share.expires-this.now()));timer.unref();websocket.once('close',()=>clearTimeout(timer));}
   });
  }catch{deny();}
 }
 close(){for(const connection of this.connections)connection.socket.terminate();this.websockets.close();this.shares.clear();this.tickets.clear();}
}
