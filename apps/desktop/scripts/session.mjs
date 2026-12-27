import {fork} from 'node:child_process';
import {operationError} from './capabilities.mjs';
import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {acquireOwnedLock,releaseOwnedLock} from './owned-lock.mjs';
import {connect} from 'node:net';
import path from 'node:path';

export async function launchSupervisor(dir,id,binary,args,worker='./supervisor.mjs',environment){
 const lock=path.join(dir,'running.lock');
 const lease=await acquireOwnedLock(lock,'worker');
 let supervisor;
 try{
  supervisor=fork(new URL(worker,import.meta.url),[],{
   detached:true,windowsHide:true,execArgv:[],stdio:['ignore','ignore','ignore','ipc'],...(environment?{env:environment}:{})
  });
  await once(supervisor,'spawn');
 }catch(error){
  await releaseOwnedLock(lock,lease.token);
  throw error;
 }
 supervisor.unref();
 // After handoff only the supervisor may release the lock, even if IPC fails.
 try{
  const result=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(operationError('timeout','Supervisor startup timed out')),40000);
   supervisor.once('message',message=>{clearTimeout(timer);resolve(message)});
   supervisor.once('disconnect',()=>{clearTimeout(timer);reject(Error('Supervisor disconnected during startup'))});
   supervisor.on('error',error=>{clearTimeout(timer);reject(error)});
   supervisor.send({dir,id,binary,args,generation:randomUUID(),lockToken:lease.token});
  });
  if(result.error)throw Error(result.error);
 }finally{
  if(supervisor.connected)supervisor.disconnect();
 }
}

// One challenge per connection binds both directions to this VM and launch.
export function sign({secret,id,generation},...fields){
 return createHmac('sha256',secret).update(JSON.stringify([id,generation,...fields])).digest('hex');
}
export function verify(actual,expected){
 if(typeof actual!=='string'||!/^[0-9a-f]{64}$/.test(actual)||
    !timingSafeEqual(Buffer.from(actual),Buffer.from(expected)))throw Error('Supervisor identity mismatch');
}
export async function line(socket){
 let buffer='';
 for await(const chunk of socket.iterator({destroyOnReturn:false})){
  buffer+=chunk;
  if(buffer.length>16384)break;
  if(buffer.endsWith('\n'))return JSON.parse(buffer);
 }
 throw Error('Incomplete supervisor response');
}
export async function contact(dir,id,action='status',generation){
 const session=JSON.parse(await readFile(path.join(dir,'running.lock','session.json'),'utf8'));
 if(session.id!==id||!Number.isInteger(session.port)||session.port<1||session.port>65535||
    !/^[0-9a-f]{64}$/.test(session.secret)||!session.generation||
    (generation && session.generation!==generation))throw Error('Invalid supervisor session');
 const socket=connect(session.port,'127.0.0.1');
 const timer=setTimeout(()=>socket.destroy(operationError('timeout','Supervisor timed out')),action==='status'?2000:action==='shutdown'?150000:65000);
 try{
  socket.setEncoding('utf8');
  const {nonce,proof}=await line(socket);
  verify(proof,sign(session,'hello',nonce));
  const request=randomUUID();
  socket.write(JSON.stringify({action,request,proof:sign(session,'control',nonce,request,action)})+'\n');
  const reply=await line(socket);
  verify(reply.proof,sign(session,'result',nonce,request,reply.result));
  if(reply.result.error)throw operationError(reply.result.outcome||'failed',reply.result.error);
  return {...reply.result,generation:session.generation};
 }finally{
  clearTimeout(timer);
  socket.destroy();
 }
}
