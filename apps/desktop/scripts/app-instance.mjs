// Per-user manager handoff. A private descriptor authenticates both directions;
// an arbitrary process occupying the HTTP port must never receive the owner key.
import {mkdir,lstat,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {sign,verify} from './session.mjs';

const identity='virtufold-manager';
function privateEntry(info,directory){
 if(info.isSymbolicLink()||!(directory?info.isDirectory():info.isFile()))throw Error('The application instance descriptor must not be a link.');
 if(process.getuid&& (info.uid!==process.getuid()||(info.mode&(directory?0o022:0o077))))throw Error('The application instance descriptor must be private to your account.');
}
export async function instanceFile(port,home=homedir()){
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('VIRTUFOLD_PORT must be an integer between 1 and 65535.');
 const base=path.join(home,'.virtufold');
 await mkdir(base,{recursive:true,mode:0o700});privateEntry(await lstat(base),true);
 const directory=path.join(base,'instances');
 await mkdir(directory,{mode:0o700}).catch(error=>{if(error.code!=='EEXIST')throw error;});
 const info=await lstat(directory);privateEntry(info,true);
 if(process.getuid&&(info.mode&0o077))throw Error('The application instance directory must have owner-only permissions (0700).');
 return path.join(directory,port+'.json');
}
async function readDescriptor(file,port){
 try{
  privateEntry(await lstat(file),false);
  const descriptor=JSON.parse(await readFile(file,'utf8'));
  if(descriptor.version!==1||descriptor.id!==identity||descriptor.port!==port||!['direct','libvirt'].includes(descriptor.backend)||!/^[0-9a-f]{64}$/.test(descriptor.secret??'')||!/^[0-9a-f-]{36}$/.test(descriptor.generation??''))throw Error('Invalid application instance descriptor.');
  return descriptor;
 }catch(error){if(error.code==='ENOENT')return;throw error;}
}
export async function publishInstance({file,port,backend,secret}){
 const descriptor={version:1,id:identity,port,backend,secret,generation:randomUUID()};
 const temporary=file+'.'+randomUUID()+'.tmp';
 try{await writeFile(temporary,JSON.stringify(descriptor),{mode:0o600,flag:'wx'});await rename(temporary,file);}
 finally{await unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error;});}
 return descriptor;
}
export async function removeInstance(file,descriptor){
 if((await readDescriptor(file,descriptor.port))?.generation===descriptor.generation)await unlink(file).catch(error=>{if(error.code!=='ENOENT')throw error;});
}
export async function contactInstance({file,port,backend,action='open',request=fetch,timeout=1500}){
 const descriptor=await readDescriptor(file,port);if(!descriptor)return false;
 const nonce=randomUUID();
 const proof=sign(descriptor,'manager-request',nonce,action,backend);
 let response;
 try{response=await request('http://127.0.0.1:'+port+'/instance/'+action,{method:'POST',headers:{Origin:'http://127.0.0.1:'+port,'Content-Type':'application/json'},body:JSON.stringify({nonce,proof,backend}),signal:AbortSignal.timeout(timeout)});}
 catch(error){if(error.cause?.code==='ECONNREFUSED'||error.code==='ECONNREFUSED')return false;throw Error('Could not authenticate the existing VirtuFold manager. Close the old manager or choose another VIRTUFOLD_PORT.');}
 let reply;
 try{reply=await response.json();verify(reply.proof,sign(descriptor,'manager-result',nonce,action,reply.result));}
 catch{throw Error('The process on this port is not the authenticated VirtuFold manager. Close it or choose another VIRTUFOLD_PORT.');}
 if(reply.result.error)throw Error(reply.result.error);
 if(response.status!==200||reply.result.accepted!==true)throw Error('The authenticated manager did not accept this operation.');
 return true;
}
export async function instanceRequest(req,descriptor,{open,requestQuit=()=>''}){
 const action=req.url?.slice('/instance/'.length);
 if(req.method!=='POST'||!['open','quit'].includes(action))return {status:405,body:{error:'Unsupported manager operation'}};
 try{
  let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>2048)throw Error('Request too large');}
  const {nonce,proof,backend}=JSON.parse(body);
  if(!/^[0-9a-f-]{36}$/.test(nonce??'')||!['direct','libvirt'].includes(backend))throw Error('Invalid manager request');
  verify(proof,sign(descriptor,'manager-request',nonce,action,backend));
  const mismatch=backend!==descriptor.backend;
  // Reserve shutdown admission synchronously before acknowledging it. Transport
  // shutdown belongs to the HTTP response's finish handler, not a later timer.
  const busy=!mismatch&&action==='quit'?requestQuit():'';
  const result=mismatch?{error:`This port is already running the ${descriptor.backend} backend. Quit that manager before starting ${backend}, or set a different VIRTUFOLD_PORT.`}:busy?{error:busy}:{accepted:true};
  if(result.accepted&&action==='open')await open();
  return {status:result.accepted?200:409,body:{result,proof:sign(descriptor,'manager-result',nonce,action,result)}};
 }catch{return {status:403,body:{error:'Invalid manager authorization'}};}
}
