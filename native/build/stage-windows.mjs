// Stage a relocatable development runtime; never replace an installed runtime.
import {mkdir,readFile,writeFile,copyFile,cp,readdir,stat,access} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {peImports} from './pe-imports.mjs';
import {windows11CoreFiles} from '../../apps/desktop/scripts/firmware.mjs';
const run=promisify(execFile),root=fileURLToPath(new URL('../../',import.meta.url));
const cache=path.join(root,'.native-build'),source=path.join(cache,'qemu-11.2'),build=path.join(cache,'qemu-11.2-build'),ucrt=path.join(cache,'msys64/ucrt64');
const destination=path.join(cache,'staged-runtimes','windows-x64-11.2.0-'+randomUUID());await mkdir(destination,{recursive:true});
const hash=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
const pending=[],copied=new Map(),providedByWindows=new Set();
async function include(file,relative=path.basename(file)){
 const key=relative.toLowerCase();if(copied.has(key))return;
 const target=path.join(destination,relative);await mkdir(path.dirname(target),{recursive:true});await copyFile(file,target);copied.set(key,{source:file,file:relative});
 if(/\.(exe|dll)$/i.test(file))pending.push(file);
}
for(const file of ['qemu-system-x86_64.exe','qemu-img.exe'])await include(path.join(build,file));
for(const file of ['virtufold-tpm.dll','virtufold-tpm-tool.exe'])await include(path.join(cache,'tpm-build/Release',file));
await include(path.join(ucrt,'bin/gdk-pixbuf-query-loaders.exe'));
const loaders=path.join(ucrt,'lib/gdk-pixbuf-2.0/2.10.0/loaders');
for(const file of await readdir(loaders))if(file.endsWith('.dll'))await include(path.join(loaders,file),'lib/gdk-pixbuf-2.0/2.10.0/loaders/'+file);
while(pending.length){
 const file=pending.shift();
 for(const dll of peImports(await readFile(file))){
  if(copied.has(dll.toLowerCase()))continue;
  const candidate=path.join(ucrt,'bin',dll);
  try{await access(candidate);await include(candidate);continue;}catch(error){if(error.code!=='ENOENT')throw error;}
  if(/^(api|ext)-ms-/i.test(dll)){providedByWindows.add(dll);continue;}
  try{await access(path.join(process.env.SystemRoot||'C:/Windows','System32',dll));providedByWindows.add(dll);}
  catch{throw Error(`Unresolved runtime dependency ${dll} imported by ${path.basename(file)}`);}
 }
}
for(const relative of ['share/glib-2.0/schemas','share/icons/Adwaita','share/icons/hicolor','etc/fonts','share/licenses']){
 const from=path.join(ucrt,relative);try{await stat(from);}catch(error){if(error.code==='ENOENT')continue;throw error;}
 await cp(from,path.join(destination,relative),{recursive:true,dereference:true});
}
await mkdir(path.join(destination,'share'),{recursive:true});
for(const file of await readdir(path.join(source,'pc-bios'))){
 if(/\.(bin|rom)$/.test(file)||file==='edk2-licenses.txt')await include(path.join(source,'pc-bios',file),'share/'+file);
}
await cp(path.join(source,'pc-bios/keymaps'),path.join(destination,'share/keymaps'),{recursive:true});
const plain=path.join(cache,'edk2-pv/Build/VirtuFoldPlain/RELEASE_VS2022/FV');
await include(path.join(plain,'OVMF_CODE.fd'),'share/edk2-x86_64-code.fd');
await include(path.join(plain,'OVMF_VARS.fd'),'share/edk2-i386-vars.fd');
await include(path.join(cache,'edk2-pv/Build/OvmfX64/RELEASE_VS2022/FV/OVMF.fd'),'share/virtufold-secure-code.fd');
await include(path.join(cache,'firmware/secure-vars-pv.json'),'share/virtufold-secure-vars.json');
await include(path.join(cache,'firmware/dbx_x64.efiauth2'),'share/virtufold-dbx.efiauth2');
for(const [directory,label] of [['qemu-11.2','QEMU'],['edk2-pv','EDK-II'],['ms-tpm-20-ref','Microsoft-TPM'],['vcpkg/installed/x64-windows-static/share/openssl','OpenSSL']]){
 const from=path.join(cache,directory);
 for(const file of await readdir(from))if(/^(LICENSE|COPYING|NOTICE|copyright)/i.test(file)&&(await stat(path.join(from,file))).isFile())await include(path.join(from,file),'licenses/'+label+'/'+file);
}
await cp(path.join(root,'native'),path.join(destination,'sources/virtufold-native'),{recursive:true,filter:file=>!file.split(path.sep).some(part=>part==='__pycache__')&&!/\.py[co]$/.test(file)});
await run('git',['-C',source,'archive','--format=tar','--output='+path.join(destination,'sources/qemu-11.2.0.tar'),'HEAD'],{windowsHide:true});
const {stdout:patch}=await run('git',['-C',source,'diff','--binary'],{windowsHide:true,maxBuffer:8*1024*1024});
await writeFile(path.join(destination,'sources/virtufold-qemu.patch'),patch);
await include(path.join(root,'native/qemu/tpm_virtufold.c'),'sources/tpm_virtufold.c');
const {stdout:firmwarePatch}=await run('git',['-C',path.join(cache,'edk2-pv'),'diff','--binary'],{windowsHide:true,maxBuffer:8*1024*1024});
await writeFile(path.join(destination,'sources/virtufold-edk2.patch'),firmwarePatch);
const packages=[];
const local=path.join(cache,'msys64/var/lib/pacman/local');
for(const item of await readdir(local)){
 let text;try{text=await readFile(path.join(local,item,'desc'),'utf8');}catch{continue;}
 const fields=Object.fromEntries(text.trim().split(/\r?\n\r?\n/).map(block=>{const [key,...values]=block.split(/\r?\n/);return [key.replaceAll('%',''),values];}));
 packages.push({name:fields.NAME?.[0],version:fields.VERSION?.[0],licenses:fields.LICENSE??[],url:fields.URL?.[0],packager:fields.PACKAGER?.[0]});
}
await writeFile(path.join(destination,'toolchain-packages.json'),JSON.stringify({scope:'Installed isolated build toolchain; includes packages not shipped in this runtime',packages},null,2));
const files={};async function inventory(dir,relative=''){
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const name=path.posix.join(relative,entry.name),file=path.join(dir,entry.name);
  if(entry.isDirectory())await inventory(file,name);else if(entry.isFile())files[name]={sha256:await hash(file),bytes:(await stat(file)).size};else throw Error('Unexpected staged filesystem entry: '+name);
 }
}
await inventory(destination);
const svsm=await readFile(path.join(cache,'edk2-pv/OvmfPkg/VirtMmCommunicationDxe/Svsm.c'),'utf8');
if(!svsm.includes('if (!MemEncryptSevSnpIsEnabled ())'))throw Error('Build the firmware with the checked SNP probe prerequisite before staging');
const manifest={version:1,platform:'win32',arch:'x64',qemuVersion:'11.2.0',qemuCommit:'88504569ca0b866453260fbc01f7990bbbf40b47',firmwareCommit:'556dcfb466e9f05affeaff881d738807f8156d3c',dbxCommit:'81b51ff1a4bcbba9f61464df6c2d9413b86f687d',nativeTpmAbi:1,display:'gtk',secureBoot:{model:'uefi-vars-x64',code:'share/virtufold-secure-code.fd',template:'share/virtufold-secure-vars.json',firmwareFixes:['virt-mm-snp-probe-guard']},windows11InstallationVerified:false,providedByWindows:[...providedByWindows].sort(),files};
if(process.env.VIRTUFOLD_WINDOWS_ACCEPTANCE){
 const proof=JSON.parse(await readFile(process.env.VIRTUFOLD_WINDOWS_ACCEPTANCE,'utf8'));
 if(!['sata','nvme'].includes(proof.controller)||!Array.isArray(proof.accelerators)||!proof.accelerators.length||proof.accelerators.some(value=>!['whpx','tcg'].includes(value)))throw Error('Guest acceptance must identify tested storage and accelerators');
 if(proof.version!==1||!['secureBoot','tpm2Ready','guestDesktopLogin','guestReboot','installedOsBootWithoutIso'].every(key=>proof[key]===true)||!/^[a-f0-9]{64}$/.test(proof.evidenceSha256??''))throw Error('Incomplete Windows guest acceptance record');
 for(const name of windows11CoreFiles)if(proof.files?.[name]!==files[name]?.sha256)throw Error('Guest acceptance does not match staged file '+name);
 manifest.windows11Acceptance=proof;manifest.windows11InstallationVerified=true;
}
await writeFile(path.join(destination,'virtufold-runtime.json'),JSON.stringify(manifest,null,2));
console.log(JSON.stringify({destination,files:Object.keys(files).length,developmentRuntime:true,windows11InstallationVerified:manifest.windows11InstallationVerified},null,2));
