import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const helper=fileURLToPath(new URL('./libvirt-console.py',import.meta.url));
export async function describeLibvirtConsole(id){
 const {stdout}=await promisify(execFile)('/usr/bin/python3',[helper,'describe',id],{timeout:10000,maxBuffer:16384});return JSON.parse(stdout);
}
export async function connectLibvirtConsole(endpoint){
 const child=spawn('/usr/bin/python3',[helper,'connect',endpoint.id,endpoint.generation],{stdio:['ignore','pipe','pipe','pipe']});
 const channel=child.stdio[3];let diagnostic='';child.stderr.on('data',bytes=>{diagnostic=(diagnostic+bytes).slice(-2048);});
 channel.on('error',()=>{});
 try{await new Promise((resolve,reject)=>{
  let text='';const timer=setTimeout(()=>reject(Error('Libvirt graphics connection timed out.')),10000);
  const finish=(error)=>{clearTimeout(timer);error?reject(error):resolve();};
  child.once('error',finish);child.once('exit',()=>finish(Error(diagnostic||'Libvirt graphics connection closed.')));
  child.stdout.on('data',bytes=>{text+=bytes;if(text.length>4096)return finish(Error('Invalid libvirt graphics response'));if(text.includes('\n')){try{if(JSON.parse(text).ready!==true)throw Error('Invalid libvirt graphics response');finish();}catch(error){finish(error);}}});
 });}catch(error){child.kill();channel.destroy();throw error;}
 channel.once('close',()=>{if(child.exitCode===null)child.kill();});child.once('exit',()=>channel.destroy());
 return channel;
}
