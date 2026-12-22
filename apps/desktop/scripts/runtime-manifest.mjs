import {readFile,lstat,realpath} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

// Build-time verification. A manifest records integrity, not publisher trust or
// completed guest acceptance. Copy only these files and verify the copy again.
export async function verifyRuntime(directory){
 const root=await realpath(directory);
 if(!(await lstat(path.join(root,'virtufold-runtime.json'))).isFile())throw Error('Runtime manifest must be a regular file');
 const manifest=JSON.parse(await readFile(path.join(root,'virtufold-runtime.json'),'utf8'));
 if(manifest.version!==1||manifest.platform!=='win32'||manifest.arch!=='x64'||manifest.nativeTpmAbi!==1||manifest.display!=='gtk')throw Error('Unsupported native Windows runtime manifest');
 if(!/^\d+\.\d+\.\d+$/.test(manifest.qemuVersion)||!manifest.files||Array.isArray(manifest.files))throw Error('Invalid runtime identity');
 const names=new Set();
 for(const [relative,record] of Object.entries(manifest.files)){
  if(!relative||relative.includes('\\')||relative.includes(':')||relative.startsWith('/')||relative.split('/').some(part=>!part||part==='.'||part==='..'||/[. ]$/.test(part)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))||names.has(relative.toLowerCase()))throw Error('Unsafe or duplicate runtime path: '+relative);
  names.add(relative.toLowerCase());
  if(!record||!Number.isSafeInteger(record.bytes)||record.bytes<0||!/^[a-f0-9]{64}$/.test(record.sha256))throw Error('Invalid runtime digest: '+relative);
  let file=root;
  for(const part of relative.split('/')){file=path.join(file,part);if((await lstat(file)).isSymbolicLink())throw Error('Runtime links are not permitted: '+relative);}
  const info=await lstat(file);if(!info.isFile()||info.size!==record.bytes)throw Error('Runtime size mismatch: '+relative);
  const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);
  if(hash.digest('hex')!==record.sha256)throw Error('Runtime checksum mismatch: '+relative);
 }
 for(const required of ['qemu-system-x86_64.exe','qemu-img.exe','virtufold-tpm.dll','virtufold-tpm-tool.exe','gdk-pixbuf-query-loaders.exe','share/edk2-x86_64-code.fd','share/edk2-i386-vars.fd','share/virtufold-secure-code.fd','share/virtufold-secure-vars.json'])if(!names.has(required))throw Error('Incomplete native runtime: '+required);
 if(manifest.secureBoot?.model!=='uefi-vars-x64'||manifest.secureBoot.code!=='share/virtufold-secure-code.fd'||manifest.secureBoot.template!=='share/virtufold-secure-vars.json')throw Error('Unsupported Secure Boot runtime configuration');
 if(!manifest.secureBoot.firmwareFixes?.includes('virt-mm-snp-probe-guard'))throw Error('The runtime predates the required protected firmware warm-reset fix');
 return {manifest,files:Object.keys(manifest.files).length,root};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const {manifest,files}=await verifyRuntime(process.argv[2]);
 console.log(JSON.stringify({qemuVersion:manifest.qemuVersion,files,windows11InstallationVerified:manifest.windows11InstallationVerified===true}));
}
