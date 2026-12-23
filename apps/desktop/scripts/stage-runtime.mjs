import {cp,mkdir,readFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
// Runtime roots only; optional SSH acceleration is unnecessary for readiness checks.
export async function stageRuntime(root,target){
 // shortcut: the locked required dependencies are hoisted; update resolution if npm introduces nested versions.
 const copied=new Set();
 async function copy(name){
  if(copied.has(name))return;copied.add(name);
  const source=path.join(root,'node_modules',name),pkg=JSON.parse(await readFile(path.join(source,'package.json'),'utf8'));
  await mkdir(path.dirname(path.join(target,'node_modules',name)),{recursive:true});
  await cp(source,path.join(target,'node_modules',name),{recursive:true,filter:file=>!file.slice(source.length).split(path.sep).includes('node_modules')});
  for(const dependency of Object.keys(pkg.dependencies??{}))await copy(dependency);
 }
 for(const name of ['ws','@xmldom/xmldom','node-pty','ssh2'])await copy(name);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)await stageRuntime(process.cwd(),path.resolve(process.argv[2]));
