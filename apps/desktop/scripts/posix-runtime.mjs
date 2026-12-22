// Integrity metadata for POSIX runtimes; never imports Windows guest acceptance.
import {readdir,lstat,readFile,writeFile,copyFile,mkdir,chmod} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const hash=async file=>{const value=createHash('sha256');for await(const bytes of createReadStream(file))value.update(bytes);return value.digest('hex');};
export async function recordPosixRuntime(root,{platform=process.platform,arch=process.arch,firmware=process.env.VIRTUFOLD_PROTECTED_FIRMWARE_DIR}={}){
 if(!['linux','darwin'].includes(platform))throw Error('A POSIX runtime must be built on its host platform.');
 let secureBoot;
 if(firmware){
  const source=JSON.parse(await readFile(path.join(firmware,'virtufold-runtime.json'),'utf8'));
  if(source.version!==1||source.secureBoot?.model!=='uefi-vars-x64'||source.secureBoot.code!=='share/virtufold-secure-code.fd'||source.secureBoot.template!=='share/virtufold-secure-vars.json'||!source.secureBoot.firmwareFixes?.includes('virt-mm-snp-probe-guard'))throw Error('Matching protected firmware source manifest required.');
  const names=['share/edk2-x86_64-code.fd','share/edk2-i386-vars.fd','share/virtufold-secure-code.fd','share/virtufold-secure-vars.json',...Object.keys(source.files??{}).filter(name=>name.startsWith('licenses/EDK-II/')||name==='sources/virtufold-edk2.patch')];
  for(const name of names){if(name.includes('\\')||name.split('/').some(part=>!part||part==='.'||part==='..')||!(await lstat(path.join(firmware,name))).isFile()||(await lstat(path.join(firmware,name))).isSymbolicLink())throw Error('Unsafe firmware source entry');if(!source.files?.[name]||await hash(path.join(firmware,name))!==source.files[name].sha256)throw Error('Protected firmware source digest mismatch.');await mkdir(path.dirname(path.join(root,name)),{recursive:true});await copyFile(path.join(firmware,name),path.join(root,name));await chmod(path.join(root,name),0o644);}
  secureBoot=source.secureBoot;
 }
 const files={};
 async function inspect(directory){for(const entry of await readdir(directory,{withFileTypes:true})){const file=path.join(directory,entry.name),relative=path.relative(root,file).split(path.sep).join('/');if(relative==='virtufold-runtime.json')continue;const info=await lstat(file);if(info.isSymbolicLink())throw Error('Runtime symlinks are not permitted: '+relative);if(info.isDirectory())await inspect(file);else if(info.isFile())files[relative]={bytes:info.size,sha256:await hash(file)};else throw Error('Unexpected runtime entry.');}}
 await inspect(root);
 for(const name of ['qemu-system-x86_64','qemu-img','share/keymaps/en-us'])if(!files[name])throw Error('Incomplete POSIX QEMU runtime: '+name);
 const manifest={version:1,platform,arch,qemuVersion:'11.2.0',tpmBackend:'swtpm',display:'browser',windows11InstallationVerified:false,...(secureBoot?{secureBoot}:{}),files};await writeFile(path.join(root,'virtufold-runtime.json'),JSON.stringify(manifest,null,2)+'\n');return manifest;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){const manifest=await recordPosixRuntime(path.resolve(process.argv[2]));console.log(JSON.stringify({platform:manifest.platform,qemuVersion:manifest.qemuVersion,files:Object.keys(manifest.files).length,windows11InstallationVerified:false}));}
