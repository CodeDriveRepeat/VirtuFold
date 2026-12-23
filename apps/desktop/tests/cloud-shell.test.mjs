import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {mkdtemp,readFile,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {once} from 'node:events';
import WebSocket from 'ws';
import {CloudShell,defaultWorkspace} from '../scripts/cloud-shell.mjs';
const owner='a'.repeat(64);
function request(origin,key=owner,sample){const req=Readable.from([JSON.stringify(sample===undefined?{}:{sample})]);req.method='POST';req.headers={origin,host:new URL(origin).host,'x-virtufold-key':key,'x-virtufold-token':key};return req;}
test('shell requires owner access, copies samples without overwriting and consumes tickets once',{timeout:5000},async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-shell-test-'));let shell,ws,server;
 try{
  const toolRoot=path.join(root,'tools');await mkdir(path.join(toolRoot,'examples/network-only'),{recursive:true});await writeFile(path.join(toolRoot,'examples/network-only/main.tf'),'sample');await writeFile(path.join(toolRoot,'examples/README.md'),'sample instructions');await mkdir(path.join(toolRoot,'providers'));
  server=http.createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;let killed=0,written='',resize,resolveKill;const terminated=new Promise(resolve=>resolveKill=resolve);
  shell=new CloudShell({origin,ownerKey:owner,root:path.join(root,'workspace'),toolRoot,spawn:(_bin,_args,options)=>{assert.equal(options.env.VIRTUFOLD_TOKEN,owner);assert.equal(options.env.VIRTUFOLD_ENDPOINT,origin);assert(options.env.TF_CLI_CONFIG_FILE.endsWith('.virtufold-tofurc'));return {onData(){},onExit(){},write(data){written+=data;},resize(cols,rows){resize=[cols,rows];},pause(){},resume(){},kill(){killed++;resolveKill();}};}});shell.attach(server);
  await assert.rejects(shell.open(request(origin,'b'.repeat(64))),/owner/);
  const cross=request(origin);cross.headers.origin='http://evil.invalid';await assert.rejects(shell.open(cross),/owner/);
  await assert.rejects(shell.open(request(origin,owner,'../elsewhere')),/bundled/);
  const first=await shell.open(request(origin,owner,'network-only')),second=await shell.open(request(origin,owner,'network-only'));
  assert.notEqual(first.workspace,second.workspace);assert.equal(await readFile(path.join(first.workspace,'README.md'),'utf8'),'sample instructions');assert.equal(await readFile(path.join(first.workspace,'main.tf'),'utf8'),'sample');assert(!(await readFile(path.join(first.workspace,'.virtufold-tofurc'),'utf8')).includes(owner));
  ws=new WebSocket(origin.replace('http','ws')+first.socket,{origin});await once(ws,'open');ws.send(JSON.stringify({type:'input',data:'tofu plan\r'}));ws.send(JSON.stringify({type:'resize',cols:100,rows:30}));await new Promise(r=>setTimeout(r,50));assert.equal(written,'tofu plan\r');assert.deepEqual(resize,[100,30]);
  const retry=new WebSocket(origin.replace('http','ws')+first.socket,{origin});await assert.rejects(once(retry,'open'),/403/);
  ws.send(JSON.stringify({type:'resize',cols:0,rows:0}));await once(ws,'close');await terminated;assert(killed>0);
 }finally{ws?.terminate();shell?.close();server?.close();await rm(root,{recursive:true,force:true});}
});
test('native PTY starts an ordinary-user shell and returns command output',{timeout:10000},async()=>{
 const {spawn}=await import('node-pty');
 const terminal=spawn(process.platform==='win32'?'powershell.exe':'/bin/bash',process.platform==='win32'?['-NoLogo','-NoProfile']:['--noprofile','--norc','-i'],{name:'xterm-256color',cols:80,rows:24,cwd:tmpdir(),env:{...process.env}});
 try{
  await new Promise((resolve,reject)=>{let output='';terminal.onData(data=>{output+=data;if(output.includes('VF_PTY_OK'))resolve();});terminal.onExit(({exitCode})=>reject(Error('Shell exited early: '+exitCode)));terminal.write(process.platform==='win32'?"[Console]::WriteLine(('VF_' + 'PTY_OK'))\r":"printf '\\126\\106_PTY_OK\\n'\r");});
 }finally{terminal.kill();}
});

test('new terminal workspaces use Terminal and existing workspace locations remain available',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-terminal-path-'));
 try{
  const current=path.join(root,'VirtuFold','Terminal'),legacy=path.join(root,'VirtuFold','CloudShell');
  assert.equal(defaultWorkspace(root),current);await mkdir(legacy,{recursive:true});await writeFile(path.join(legacy,'state-marker'),'retained');assert.equal(defaultWorkspace(root),legacy);await mkdir(current);assert.equal(defaultWorkspace(root),current);assert.equal(await readFile(path.join(legacy,'state-marker'),'utf8'),'retained');
 }finally{await rm(root,{recursive:true,force:true});}
});
