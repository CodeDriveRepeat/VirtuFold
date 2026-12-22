import {readFile,readdir,mkdir,writeFile,rename} from 'node:fs/promises';
import {homedir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
const prepared=new Map();
export async function runtimeEnvironment(binary,{platform=process.platform,run=promisify(execFile),cache=path.join(homedir(),'.virtufold','runtime-cache')}={}){
 if(platform!=='win32')return {...process.env};
 const runtime=path.dirname(binary);let bytes;
 try{bytes=await readFile(path.join(runtime,'virtufold-runtime.json'));}catch(error){if(error.code==='ENOENT')return {...process.env};throw error;}
 const manifest=JSON.parse(bytes);if(manifest.version!==1||manifest.display!=='gtk')return {...process.env};
 const key=createHash('sha256').update(runtime).update(bytes).digest('hex');
 if(!prepared.has(key))prepared.set(key,(async()=>{
  const directory=path.join(cache,key);await mkdir(directory,{recursive:true,mode:0o700});
  const moduleDirectory=path.join(runtime,'lib/gdk-pixbuf-2.0/2.10.0/loaders'),moduleFile=path.join(directory,'loaders.cache');
  const environment={...process.env,GSETTINGS_SCHEMA_DIR:path.join(runtime,'share/glib-2.0/schemas'),GTK_DATA_PREFIX:runtime,
   GDK_PIXBUF_MODULEDIR:moduleDirectory,GDK_PIXBUF_MODULE_FILE:moduleFile,FONTCONFIG_FILE:path.join(runtime,'etc/fonts/fonts.conf'),XDG_DATA_DIRS:path.join(runtime,'share')};
  const modules=(await readdir(moduleDirectory)).filter(file=>file.endsWith('.dll')).map(file=>path.join(moduleDirectory,file));
  if(!modules.length)throw Error('The graphical runtime is missing its image loaders. Reinstall the complete matching QEMU runtime.');
  const {stdout}=await run(path.join(runtime,'gdk-pixbuf-query-loaders.exe'),modules,{env:environment,windowsHide:true,timeout:15000,maxBuffer:1024*1024});
  const temporary=moduleFile+'.'+randomUUID()+'.tmp';await writeFile(temporary,stdout,{mode:0o600});await rename(temporary,moduleFile);
  return environment;
 })().catch(error=>{prepared.delete(key);throw error;}));
 return prepared.get(key);
}
