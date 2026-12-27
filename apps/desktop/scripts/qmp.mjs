import {operationError} from './capabilities.mjs';
import {createInterface} from 'node:readline';

// The service serializes mutations. Match replies even after a timed-out command.
export function monitor(child, timeout=30000, shutdownTimeout=120000) {
 let sequence=0, pending, failure, reason='';
 function disconnect(error){
  failure ??= error;
  pending?.finish(failure);
 }
 function wait(command,args){
  if(failure)return Promise.reject(failure);
  if(pending)return Promise.reject(operationError('conflict','QEMU monitor is busy'));
  return new Promise((resolve,reject)=>{
   const id=sequence++;
   const timer=setTimeout(()=>finish(operationError('timeout',`QEMU ${command || 'greeting'} timed out`)),timeout);
   function finish(error,value){
    clearTimeout(timer);
    pending=null;
    if(error)reject(error);
    else resolve(value);
   }
   pending={id,finish};
   if(command)child.stdin.write(JSON.stringify({execute:command,id,...(args?{arguments:args}:{})})+'\n');
  });
 }
 child.stderr.on('data',data=>{reason=(reason+data).slice(-1024)});
 child.on('error',disconnect);
 child.stdin.on('error',disconnect);
 const lines=createInterface({input:child.stdout});
 lines.on('error',disconnect);
 lines.on('close',()=>disconnect(Error(reason||'QEMU monitor disconnected')));
 lines.on('line',line=>{
  if(!pending)return;
  let message;
  try{message=JSON.parse(line)}catch{return}
  if(!message || typeof message!=='object')return;
  if(pending.id===0){
   if(message.QMP)pending.finish();
  }else if(message.id===pending.id){
   if(message.error)pending.finish(Error(message.error.desc||'QEMU command failed'));
   else if('return' in message)pending.finish(null,message.return);
  }
 });
 return {
  async execute(command,args){return wait(command,args);},
  async quit(){return wait('quit');},
  get error(){return failure?.message},
  async status(){
   const status=await wait('query-status');
   if(typeof status?.status!=='string')throw Error('Invalid QEMU status');
   return status.running ? 'running' : status.status;
  },
  async ready(id,paused=false){
   await wait();
   await wait('qmp_capabilities');
   if(!id || (await wait('query-uuid'))?.UUID!==id)throw Error('QEMU guest identity mismatch');
   const status=await wait('query-status');
   if(status?.running)return 'running';
   if(paused && ['paused','prelaunch'].includes(status?.status))return 'paused';
   throw Error('QEMU guest did not start running');
  },
  async control(action){
   if(action==='reboot')return wait('system_reset');
   await wait('system_powerdown');
   if(child.exitCode===null && child.signalCode===null){
    await new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>{
      child.off('exit',done);
      reject(operationError('timeout','Shutdown requested but QEMU has not exited. Check the guest before retrying.'));
     },shutdownTimeout);
     function done(){clearTimeout(timer);resolve()}
     child.once('exit',done);
    });
   }
   if(child.exitCode!==0)throw Error(reason||'QEMU exited abnormally during shutdown');
  }
 };
}

export function forwardedSshPort(text){
 if(typeof text!=='string')throw Error('Invalid QEMU network report');
 const rows=text.split(/\r?\n/).map(line=>line.trim().match(/^TCP\[HOST_FORWARD\]\s+\d+\s+127\.0\.0\.1\s+(\d+)\s+\S+\s+22\s+\d+\s+\d+$/)).filter(Boolean);
 if(rows.length!==1)throw Error('Expected one owned loopback SSH forwarding endpoint');
 const port=Number(rows[0][1]);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid management SSH port');return port;
}
