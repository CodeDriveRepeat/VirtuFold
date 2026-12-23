import {mkdir,open,readFile,lstat,unlink,link,copyFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {sourceResponse} from './os-catalog.mjs';
const execute=promisify(execFile);
export function cloudImageSource(url,sha256){
 const value=new URL(url);
 if(value.protocol!=='https:'||value.username||value.password||value.port||value.search||value.hash||value.hostname!=='cloud-images.ubuntu.com'||!/^\/minimal\/releases\/[a-z]+\/release-\d{8}\/ubuntu-[0-9.]+-minimal-cloudimg-amd64\.img$/.test(value.pathname)||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))throw Error('Use a dated official Ubuntu minimal amd64 image URL and its published SHA-256.');
 return value.href;
}
async function digest(file){const handle=await open(file,'r');try{const hash=createHash('sha256');for await(const chunk of handle.createReadStream())hash.update(chunk);return hash.digest('hex');}finally{await handle.close();}}
export async function cloudImage(directory,data,binary,response=sourceResponse,run=execute){
 const url=cloudImageSource(data.imageUrl,data.imageSha256);await mkdir(directory,{recursive:true,mode:0o700});const destination=path.join(directory,data.imageSha256+'.qcow2');
 const existing=await lstat(destination).catch(e=>{if(e.code!=='ENOENT')throw e;});
 if(existing){if(!existing.isFile()||await digest(destination)!==data.imageSha256)throw Error('Cached cloud image changed. Preserve it for inspection before downloading again.');}
 else{
  const partial=path.join(directory,'.'+randomUUID()+'.part');let handle,reply;
  try{
   reply=await response(url,{signal:AbortSignal.timeout(1800000)});handle=await open(partial,'wx',0o600);let bytes=0;const hash=createHash('sha256');
   for await(const chunk of reply.body){bytes+=chunk.length;if(bytes>8*1024**3)throw Error('Cloud image exceeds 8 GiB');hash.update(chunk);let offset=0;while(offset<chunk.length){const result=await handle.write(chunk,offset,chunk.length-offset);if(!result.bytesWritten)throw Error('Cloud image write made no progress');offset+=result.bytesWritten;}}
   await handle.sync();await handle.close();handle=null;if(!bytes||hash.digest('hex')!==data.imageSha256)throw Error('Cloud image SHA-256 did not match; no image was published.');
   try{await link(partial,destination);}catch(e){if(e.code==='EEXIST'){if(await digest(destination)!==data.imageSha256)throw Error('Concurrent image cache conflict');}else if(['ENOTSUP','EPERM','EXDEV','EOPNOTSUPP'].includes(e.code))await copyFile(partial,destination,constants.COPYFILE_EXCL);else throw e;}
  }finally{await reply?.body?.cancel().catch(()=>{});await handle?.close();await unlink(partial).catch(e=>{if(e.code!=='ENOENT')throw e;});}
 }
 const {stdout}=await run(binary,['info','--output=json','-f','qcow2',destination],{timeout:30000,maxBuffer:1048576,windowsHide:true});const info=JSON.parse(stdout);
 if(info.format!=='qcow2'||info['backing-filename']||info.encrypted||info['format-specific']?.data?.encrypt||!Number.isSafeInteger(info['virtual-size'])||info['virtual-size']<=0||info['virtual-size']>data.size*1024**3)throw Error('Cloud image must be standalone, unencrypted QCOW2 and fit the requested disk.');
 return {file:destination,format:'qcow2',sourceSize:(await lstat(destination)).size,sourceModified:(await lstat(destination)).mtimeMs};
}
export async function copyCloudImage(image,destination,size,binary,run=execute){
 await run(binary,['convert','-f','qcow2','-O','qcow2',image.file,destination],{timeout:1800000,maxBuffer:65536,windowsHide:true});
 await run(binary,['resize','-f','qcow2',destination,size+'G'],{timeout:30000,maxBuffer:65536,windowsHide:true});
 const after=await lstat(image.file);if(after.size!==image.sourceSize||after.mtimeMs!==image.sourceModified)throw Error('The verified image changed during copying.');
}
