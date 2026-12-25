import {readFile} from 'node:fs/promises';
import {release,arch,platform} from 'node:os';
export async function hostIdentity(){
 const os={id:platform(),versionId:null,prettyName:platform(),kernel:release(),architecture:arch()};
 if(platform()==='linux'){
  const source=await readFile('/etc/os-release','utf8');
  const fields=Object.fromEntries(source.split('\n').filter(line=>/^[A-Z_]+=/.test(line)).map(line=>{const index=line.indexOf('=');let value=line.slice(index+1);if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);return [line.slice(0,index),value];}));
  Object.assign(os,{id:fields.ID||'linux',versionId:fields.VERSION_ID||null,prettyName:fields.PRETTY_NAME||'Linux'});
 }
 return os;
}
