import {createHash} from 'node:crypto';
import {operationError} from './capabilities.mjs';

// Scoped to this service's lifetime and launch key. Never evict an operation
// while it is running, or replay it after an uncertain response.
export function requestReplay({limit=256,retention=10*60*1000,now=Date.now}={}){
 const requests=new Map();
 return (key,route,body,operation)=>{
  if(!key)return operation();
  if(typeof key!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(key))throw operationError('conflict','Invalid request identity.');
  const fingerprint=createHash('sha256').update(route+'\n'+body).digest('hex');
  const previous=requests.get(key);
  if(previous){
   if(previous.fingerprint!==fingerprint)throw operationError('conflict','Request identity was already used for a different operation.');
   return previous.result;
  }
  for(const [id,entry] of requests)if(entry.finished!==null&&now()-entry.finished>retention)requests.delete(id);
  if(requests.size>=limit)throw operationError('conflict','Too many recent operations. Wait before submitting another change.');
  const entry={fingerprint,finished:null,result:null};
  entry.result=Promise.resolve().then(operation).finally(()=>{entry.finished=now();});
  requests.set(key,entry);
  return entry.result;
 };
}
