import {mkdir,readFile,readdir,writeFile,rename,unlink,open,copyFile,link,lstat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {homedir} from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import path from 'node:path';
import {discover,releaseCatalog,sourceResponse} from './os-catalog.mjs';

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const filename=/^[A-Za-z0-9][A-Za-z0-9._-]{0,180}\.iso$/;
export class OsLibrary {
 constructor({directory=path.join(homedir(),'Downloads','VirtuFold','ISOs'),resolve=discover,catalog=releaseCatalog,response=sourceResponse}={}){
  this.directory=directory;this.records=path.join(directory,'.downloads');this.resolve=resolve;this.catalog=catalog;this.response=response;this.active=new Map();this.initializing=new Set();
 }
 async save(job){
  const file=path.join(this.records,job.id+'.json');
  await writeFile(file+'.tmp',JSON.stringify(job),{mode:0o600});await rename(file+'.tmp',file);
 }
 async snapshot(){
  let names;try{names=await readdir(this.records);}catch(error){if(error.code==='ENOENT')return {directory:this.directory,downloads:[]};throw error;}
  const downloads=[];
  for(const name of names){
   if(!uuid.test(name.replace(/\.json$/,''))||!name.endsWith('.json'))continue;
   const current=this.active.get(name.slice(0,-5));
   const job=current?.job??JSON.parse(await readFile(path.join(this.records,name),'utf8'));
   if(!uuid.test(job.id)||!filename.test(job.filename)||!/^[a-f0-9]{64}$/.test(job.sha256))throw Error('Invalid ISO download record; preserve the library for recovery');
   const row={...job};
   if(!current&&['downloading','verifying'].includes(row.status)){row.status='interrupted';row.error='The manager stopped before verification completed. Start a new download; the partial file is retained.';}
   if(row.status==='ready'){
    const file=path.join(this.directory,row.filename);
    try{const state=await lstat(file);if(!state.isFile()||state.size!==row.bytes)throw Error('File changed');row.file=file;}
    catch{row.status='missing';row.error='The verified ISO was removed or its size changed. Download it again.';}
   }
   downloads.push(row);
  }
  return {directory:this.directory,downloads:downloads.sort((a,b)=>b.created.localeCompare(a.created))};
 }
 async start(distribution){
  if(this.initializing.size+this.active.size>=2)throw Error('At most two ISO downloads can run at once');
  if(this.initializing.has(distribution)||[...this.active.values()].some(x=>x.job.distribution===distribution))throw Error('This distribution already has an active download');
  this.initializing.add(distribution);
  try{
   const release=await this.resolve(distribution);
   if(!filename.test(release.filename)||!/^[a-f0-9]{64}$/.test(release.sha256))throw Error('Release metadata contains an invalid filename or checksum');
   await mkdir(this.records,{recursive:true,mode:0o700});
   try{await lstat(path.join(this.directory,release.filename));throw Error('An ISO with this name already exists. It will not be overwritten.');}catch(error){if(error.code!=='ENOENT')throw error;}
   const job={id:randomUUID(),distribution,name:release.name,version:release.version,arch:release.arch,filename:release.filename,sha256:release.sha256,source:release.source,created:new Date().toISOString(),status:'downloading',bytes:0,total:release.size??null};
   await this.save(job);const controller=new AbortController();this.active.set(job.id,{job,controller});
   // Accepted means started, never completed. The UI polls the observed job.
   this.transfer(job,release.url,controller).catch(()=>{});
   return {id:job.id};
  }finally{this.initializing.delete(distribution);}
 }
 cancel(id){
  if(!uuid.test(id))throw Error('Invalid download identity');
  const item=this.active.get(id);if(!item)throw Error('This download is no longer active');
  item.controller.abort();return {accepted:true};
 }
 async transfer(job,url,controller){
  const partial=path.join(this.records,job.id+'.part');let handle,response;
  try{
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(24*60*60*1000)]);
   response=await this.response(url,{signal});
   const length=Number(response.headers.get('content-length'));
   if(Number.isSafeInteger(length)&&length>0){if(job.total&&job.total!==length)throw Error('Release size differs from the manifest');job.total=length;}
   handle=await open(partial,'wx',0o600);const hash=createHash('sha256');
   for await(const chunk of response.body){
    signal.throwIfAborted();job.bytes+=chunk.length;
    if(job.bytes>32*1024**3||(job.total&&job.bytes>job.total))throw Error('ISO download exceeded its declared size or 32 GiB limit');
    hash.update(chunk);
    // FileHandle.write can perform a partial write; complete every chunk.
    let offset=0;while(offset<chunk.length){const {bytesWritten}=await handle.write(chunk,offset,chunk.length-offset);if(!bytesWritten)throw Error('ISO write made no progress');offset+=bytesWritten;}
   }
   job.status='verifying';await handle.sync();await handle.close();handle=null;
   if(!job.bytes||(job.total&&job.bytes!==job.total))throw Error('ISO download was incomplete');
   if(hash.digest('hex')!==job.sha256)throw Error('SHA-256 verification failed. The ISO was not published to the library.');
   signal.throwIfAborted();
   const destination=path.join(this.directory,job.filename);
   try{await link(partial,destination);}catch(error){if(!['ENOTSUP','EPERM','EXDEV','EOPNOTSUPP'].includes(error.code))throw error;await copyFile(partial,destination,constants.COPYFILE_EXCL);}
   job.status='ready';await this.save(job);await unlink(partial);
  }catch(error){
   job.status=controller.signal.aborted?'cancelled':'failed';job.error=error.message;
   await response?.body?.cancel().catch(()=>{});
   await handle?.close().catch(()=>{});await unlink(partial).catch(()=>{});
   await this.save(job).catch(()=>{});
  }finally{this.active.delete(job.id);}
 }
}
