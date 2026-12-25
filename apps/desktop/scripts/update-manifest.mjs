// Original VirtuFold local update bundle format. Digests prove file integrity;
// they do not establish a publisher identity or authorize a remote download.
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat,readdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
export const manifestName='application-update.json';
const digest=/^[a-f0-9]{64}$/;
export async function fileDigest(file){const hash=createHash('sha256');for await(const bytes of createReadStream(file))hash.update(bytes);return hash.digest('hex');}
export function safeRelative(name){return typeof name==='string'&&name.length>0&&!name.includes('\\')&&!name.includes(':')&&!name.startsWith('/')&&name.split('/').every(part=>part&&part!=='.'&&part!=='..'&&!/[. ]$/.test(part)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));}
export function requiredFiles(platform){const exe=platform==='win32'?'.exe':'';return ['dist/index.html','dist/LICENSE','dist/THIRD_PARTY_NOTICES.txt','scripts/serve.mjs','scripts/installed-launcher.mjs','scripts/update-cli.mjs','node'+exe,'Node-LICENSE','node_modules/ws/package.json','node_modules/node-pty/package.json','node_modules/ssh2/package.json','node_modules/@xmldom/xmldom/package.json','tools/virtufold-seed'+exe,'tools/opentofu/tofu'+exe,...(platform==='win32'?['qemu/qemu-system-x86_64.exe','qemu/qemu-img.exe','qemu/virtufold-runtime.json']:[])];}
async function inventory(root,{installed=false}={}){
 const files={};const aliases=new Set();
 async function visit(relative=''){
  for(const item of await readdir(path.join(root,relative),{withFileTypes:true})){
   const name=relative?relative+'/'+item.name:item.name;if(!safeRelative(name))throw Error('Unsafe update path: '+name);
   const info=await lstat(path.join(root,name));if(info.isSymbolicLink()||!info.isFile()&&!info.isDirectory()||info.mode&0o7000)throw Error('Update bundles contain only regular files and directories: '+name);
   if(!relative&&installed&&['unins000.exe','unins000.dat','unins000.msg'].includes(item.name)&&info.isFile())continue;
   if(!relative&&!['dist','scripts','tools','node_modules','qemu','help','user','node','node.exe','Node-LICENSE',manifestName].includes(item.name))throw Error('Unexpected application layout: '+item.name);
   const key=name.toLowerCase();if(aliases.has(key))throw Error('Case-aliased update path: '+name);aliases.add(key);
   if(info.isDirectory())await visit(name);
   else if(name!==manifestName)files[name]={bytes:info.size,sha256:await fileDigest(path.join(root,name)),mode:info.mode&0o777};
  }
 }
 const info=await lstat(root);if(!info.isDirectory()||info.isSymbolicLink())throw Error('Update source must be a real application directory');await visit();return files;
}
export async function createUpdateManifest(root,version,{platform=process.platform,arch=process.arch}={}){
 if(!/^\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/.test(version)||!['win32','linux','darwin'].includes(platform)||!['x64','arm64'].includes(arch))throw Error('Invalid application version or platform');
 const files=await inventory(root);for(const name of requiredFiles(platform))if(!files[name])throw Error('Incomplete update application: '+name);
 const manifest={schemaVersion:1,product:'VirtuFold',version,platform,arch,files};await writeFile(path.join(root,manifestName),JSON.stringify(manifest,null,2)+'\n',{mode:0o644});return {manifest,sha256:await fileDigest(path.join(root,manifestName))};
}
export async function verifyUpdateBundle(root,expected,{platform=process.platform,arch=process.arch,installed=false}={}){
 if(!digest.test(expected??''))throw Error('An explicit expected manifest SHA256 is required');
 const manifestFile=path.join(root,manifestName),info=await lstat(manifestFile);if(!info.isFile()||info.isSymbolicLink()||info.size>16*1024*1024)throw Error('Invalid update manifest file');
 if(await fileDigest(manifestFile)!==expected)throw Error('Update manifest SHA256 mismatch');
 const manifest=JSON.parse(await readFile(manifestFile,'utf8'));
 if(manifest.schemaVersion!==1||manifest.product!=='VirtuFold'||manifest.platform!==platform||manifest.arch!==arch||!/^\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/.test(manifest.version)||!manifest.files||Array.isArray(manifest.files))throw Error('Update identity/platform mismatch');
 for(const name of requiredFiles(platform))if(!manifest.files[name])throw Error('Incomplete update application: '+name);
 const actual=await inventory(root,{installed});if(Object.keys(actual).length!==Object.keys(manifest.files).length)throw Error('Update file set differs from manifest');
 for(const [name,record] of Object.entries(manifest.files)){
  if(!safeRelative(name)||!record||!Number.isSafeInteger(record.bytes)||record.bytes<0||!digest.test(record.sha256)||!Number.isInteger(record.mode)||record.mode<0||record.mode>0o777)throw Error('Invalid update file record');
  // Extraction may apply a more restrictive umask. Preserve required owner
  // permissions and reject additional permissions; staging restores the record.
  const found=actual[name];if(!found||found.bytes!==record.bytes||found.sha256!==record.sha256||platform!=='win32'&&((found.mode&record.mode)!==found.mode||(found.mode&0o700)!==(record.mode&0o700)))throw Error('Update file integrity mismatch: '+name);
 }
 return manifest;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){const result=await createUpdateManifest(path.resolve(process.argv[2]||''),process.argv[3]);console.log(JSON.stringify({manifest:path.join(path.resolve(process.argv[2]),manifestName),sha256:result.sha256}));}
