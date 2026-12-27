import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {mkdtemp,readFile,rm,mkdir,writeFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import {once} from 'node:events';
import WebSocket from 'ws';
import {CloudShell,defaultWorkspace,terminalEnvironment} from '../scripts/cloud-shell.mjs';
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

test('automated sample pins latest LTS once and uses bundled OpenTofu without host installation',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-lts-shell-')),toolRoot=fileURLToPath(new URL('../tools/',import.meta.url)),origin='http://127.0.0.1:18491';let shell,calls=0;
 const image={name:'Ubuntu 26.04.1 LTS',url:'https://cloud-images.ubuntu.com/minimal/releases/resolute/release-20261215/ubuntu-26.04-minimal-cloudimg-amd64.img',sha256:'a'.repeat(64)};
 try{shell=new CloudShell({root,toolRoot,origin,ownerKey:owner,discoverLts:async()=>{calls++;if(calls>1)throw Error('offline');return image}});
 const first=await shell.open(request(origin,owner,'two-vm-lab'));assert.equal(first.tofuAvailable,true);assert.deepEqual(JSON.parse(await readFile(path.join(first.workspace,'ubuntu-lts.auto.tfvars.json'),'utf8')),{image_url:image.url,image_sha256:image.sha256});
 const ticket=shell.tickets.get(new URL(first.socket,origin).searchParams.get('ticket'));assert.equal(ticket.environment.PATH.split(path.delimiter)[0],path.join(toolRoot,'opentofu'));
 const reconnect=Readable.from([JSON.stringify({workspace:first.workspaceId})]);reconnect.method='POST';reconnect.headers=request(origin).headers;await shell.open(reconnect);assert.equal(calls,1);
 await assert.rejects(shell.open(request(origin,owner,'two-vm-lab')),/offline/);assert.equal((await readdir(root)).filter(name=>name.startsWith('two-vm-lab-')).length,1);
 }finally{shell?.close();await rm(root,{recursive:true,force:true})}
});

test('Windows terminal environment preserves one case-insensitive PATH and prefers bundled tools',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-path-'));try{await mkdir(path.join(root,'opentofu'));await writeFile(path.join(root,'opentofu/tofu.exe'),'fixture');const inherited={Path:'C:\\Windows;C:\\Tools',KEEP:'retained'},result=terminalEnvironment(root,inherited,'win32');assert.equal(result.PATH,path.join(root,'opentofu')+';'+inherited.Path);assert(!('Path' in result));assert.equal(result.KEEP,'retained');assert.equal(inherited.Path,'C:\\Windows;C:\\Tools')}finally{await rm(root,{recursive:true,force:true})}
});

test('workspace-only setup persists validated sample inputs without a PTY ticket or private key',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-iac-inputs-')),toolRoot=fileURLToPath(new URL('../tools/',import.meta.url)),origin='http://127.0.0.1:18491';const shell=new CloudShell({root,toolRoot,origin,ownerKey:owner});
 const req=body=>{const value=Readable.from([JSON.stringify(body)]);value.method='POST';value.headers=request(origin).headers;return value;};
 try{
  const result=await shell.open(req({sample:'network-vm',terminal:false,variables:{iso_path:'/tmp/linux.iso',accelerator:'tcg'}}));assert.equal(result.socket,null);assert.equal(shell.tickets.size,0);assert.deepEqual(JSON.parse(await readFile(path.join(result.workspace,'terraform.tfvars.json'))),{iso_path:'/tmp/linux.iso',accelerator:'tcg'});
  await assert.rejects(shell.open(req({sample:'two-vm-lab',terminal:false,variables:{ssh_public_key:'-----BEGIN OPENSSH PRIVATE KEY-----'}})),/public key/);
  await assert.rejects(shell.open(req({sample:'network-only',variables:{unexpected:'ignored'}})),/Invalid sample/);
 }finally{shell.close();await rm(root,{recursive:true,force:true});}
});

test('reopening after upgrade refreshes only generated mirror configuration and preserves state/custom config',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-mirror-upgrade-')),origin='http://127.0.0.1:18491',toolRoot=fileURLToPath(new URL('../tools/',import.meta.url)),shell=new CloudShell({root,toolRoot,origin,ownerKey:owner});
 const req=()=>{const value=Readable.from([JSON.stringify({workspace:'',terminal:false})]);value.method='POST';value.headers=request(origin).headers;return value;};
 try{
  await shell.open(req());const config=path.join(root,'.virtufold-tofurc'),current=await readFile(config,'utf8'),old=current.replace(JSON.stringify(path.join(toolRoot,'providers')),JSON.stringify('/old/app/tools/providers'));assert.notEqual(old,current);await writeFile(config,old);await writeFile(path.join(root,'terraform.tfstate'),'retained state');await shell.open(req());assert.equal(await readFile(config,'utf8'),current);assert.equal(await readFile(path.join(root,'terraform.tfstate'),'utf8'),'retained state');
  const custom=old+'# Owner customization\n';await writeFile(config,custom);await shell.open(req());assert.equal(await readFile(config,'utf8'),custom);
 }finally{shell.close();await rm(root,{recursive:true,force:true});}
});
