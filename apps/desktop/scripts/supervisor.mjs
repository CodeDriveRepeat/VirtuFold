import {startSwtpm,socketPlaceholder} from './swtpm.mjs';
import {openConsole,initializeRemoteConsole} from './console.mjs';
import {spawn} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {adoptOwnedLock,releaseOwnedLock} from './owned-lock.mjs';
import {createServer} from 'node:net';
import path from 'node:path';
import {monitor,forwardedSshPort} from './qmp.mjs';
import {operationError} from './capabilities.mjs';
import {line,sign,verify} from './session.mjs';
import {holdWindowsPower} from './windows-power.mjs';

process.once('message',async ({dir,id,binary,args,generation,lockToken})=>{
 const lock=path.join(dir,'running.lock');
 const file=path.join(lock,'session.json');
 const session={id,generation,secret:randomBytes(32).toString('hex')};
 let child,remoteConsole,power,tpm,sshPort;
 let state='starting',failure,qmp,closed,statusRequest,busy=false;
 async function run(action){
  if(failure || qmp?.error)throw Error(failure||qmp.error);
  if(action==='status'){
   if(state==='starting'||busy)return {state:busy==='shutdown' ? 'shutting down' : busy ? 'resetting' : state};
   return statusRequest ??= qmp.status().then(state=>({state,remoteConsoleAvailable:Boolean(remoteConsole),...(sshPort?{sshPort}:{})})).finally(()=>{statusRequest=undefined});
  }
  if(action==='remote-console'){if(busy||state!=='running')throw operationError('conflict','The VM is not ready for viewing.');if(!remoteConsole)throw operationError('unsupported','Restart this VM with the current VNC-enabled runtime to enable browser viewing.');return {...remoteConsole,id,generation};}
  if(action==='console')return openConsole(child.pid);
  if(!['shutdown','reboot'].includes(action))throw operationError('unsupported','Unavailable VM action');
  if(busy || state!=='running')throw operationError('conflict','Unavailable VM action');
  busy=action;
  try{
   await statusRequest;
   await qmp.control(action);
   if(action==='shutdown')await closed;
   return {accepted:true};
  }finally{busy=false}
 }
 const server=createServer(async socket=>{
  socket.on('error',()=>socket.destroy());
  socket.setEncoding('utf8');
  socket.setTimeout(3000,()=>socket.destroy());
  try{
   const nonce=randomUUID();
   socket.write(JSON.stringify({nonce,proof:sign(session,'hello',nonce)})+'\n');
   const {action,request,proof}=await line(socket);
   verify(proof,sign(session,'control',nonce,request,action));
   socket.setTimeout(0);
   const result=await run(action).catch(e=>({error:e.message,outcome:e.outcome||'failed'}));
   socket.end(JSON.stringify({result,proof:sign(session,'result',nonce,request,result)})+'\n');
  }catch{socket.destroy()}
 });
 server.maxConnections=16;
 async function release(){
  await tpm?.close();
  await power?.close();
  server.close();
  await releaseOwnedLock(lock,lockToken);
 }
 try{
  await adoptOwnedLock(lock,lockToken);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  session.port=server.address().port;
  await writeFile(file,JSON.stringify(session),{flag:'wx',mode:0o600});
  power=await holdWindowsPower();
  if(args.includes('emulator,id=vtpm,chardev=vtpm')){tpm=await startSwtpm(dir,id,path.dirname(binary),binary);args=args.map(arg=>arg.replace(socketPlaceholder,tpm.socket.replaceAll(',',',,')));}
  child=spawn(binary,[...args,'-uuid',id],{cwd:dir,windowsHide:true});
  closed=new Promise(resolve=>child.once('close',resolve)).then(release).catch(e=>{failure=e.message});
  qmp=monitor(child);
  state=await qmp.ready(id,args.includes('-S'));
  if(args.some(arg=>arg.includes('hostfwd=tcp:127.0.0.1:0-:22')))sshPort=forwardedSshPort(await qmp.execute('human-monitor-command',{'command-line':'info usernet'}));
  if(args.includes('-vnc'))remoteConsole=await initializeRemoteConsole(qmp);
  if(qmp.error || child.exitCode!==null || child.signalCode!==null)throw Error(qmp.error||'QEMU exited during startup');
 }catch(error){
  failure=error.message;
  if(child&&closed&&child.exitCode===null&&child.signalCode===null){child.kill();await closed;}
  if(!closed){
   await tpm?.close();
  await power?.close();
   server.close();
   await releaseOwnedLock(lock,lockToken).catch(()=>{});
  }
 }
 if(process.connected)process.send({error:failure},()=>{});
});
