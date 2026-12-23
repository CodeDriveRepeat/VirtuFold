import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {stat} from 'node:fs/promises';
const root=path.resolve(process.argv[2]);
const platform=process.platform==='win32'?'windows':process.platform==='darwin'?'darwin':'linux',arch=process.arch==='x64'?'amd64':'arm64';
for(const file of ['tools/PROVIDER_NOTICES.txt','tools/examples/README.md','tools/examples/network-only/main.tf','tools/examples/network-vm/main.tf',`tools/providers/registry.opentofu.org/codedriverepeat/virtufold/0.1.1/${platform}_${arch}/terraform-provider-virtufold_v0.1.1${process.platform==='win32'?'.exe':''}`])assert((await stat(path.join(root,file))).size>0,'Missing packaged IaC file: '+file);
const {spawn}=createRequire(path.join(root,'shell-probe.cjs'))('node-pty');
const terminal=spawn(process.execPath,['-e','console.log("VF_PACKAGED_PTY")'],{cwd:root,cols:80,rows:24,name:'xterm-256color',env:{...process.env}});
try{
 await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Packaged PTY timeout')),10000);terminal.onData(data=>{output+=data;});terminal.onExit(({exitCode})=>{clearTimeout(timer);try{assert.equal(exitCode,0);assert(output.includes('VF_PACKAGED_PTY'),'Packaged PTY output missing');resolve();}catch(e){reject(e);}});});
 console.log('PASS packaged PTY: staged Node loads the staged native addon and executes a child process');
}finally{terminal.kill();}
