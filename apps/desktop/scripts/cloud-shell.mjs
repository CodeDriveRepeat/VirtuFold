import ssh2 from 'ssh2';
import {ubuntuLts} from './ubuntu-lts.mjs';
import {existsSync} from 'node:fs';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,cp,writeFile,readFile,rename,access,lstat} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execute=promisify(execFile);
import {WebSocketServer} from 'ws';
import {operationError} from './capabilities.mjs';
const tools=fileURLToPath(new URL('../tools/',import.meta.url));
export const samples=['network-only','network-vm','two-vm-lab','vm-with-devices'];
export function defaultWorkspace(base=homedir()){
 const current=path.join(base,'VirtuFold','Terminal'),legacy=path.join(base,'VirtuFold','CloudShell');
 return !existsSync(current)&&existsSync(legacy)?legacy:current;
}
export function terminalEnvironment(toolRoot,inherited=process.env,platform=process.platform){
 const environment={...inherited};
 if(platform==='win32')for(const key of Object.keys(environment))if(key.toUpperCase()==='PATH'&&key!=='PATH'){environment.PATH??=environment[key];delete environment[key]}
 const delimiter=platform==='win32'?';':path.delimiter;
 if(platform!=='win32')environment.PATH=[...(platform==='darwin'?['/opt/homebrew/bin','/usr/local/bin']:[]),path.join(homedir(),'.local/bin'),environment.PATH||''].join(delimiter);
 const bundled=path.join(toolRoot,'opentofu');
 if(existsSync(path.join(bundled,platform==='win32'?'tofu.exe':'tofu')))environment.PATH=bundled+delimiter+(environment.PATH||'');
 return environment;
}
export async function assertOrdinaryUser(){
  if(process.getuid?.()===0)throw operationError('denied','The terminal must run as an ordinary desktop user.');
  if(process.platform==='win32'){let elevated=true;try{const check=await execute('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command','([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)'],{timeout:5000,windowsHide:true});elevated=check.stdout.trim()!=='False';}catch{}if(elevated)throw operationError('denied','Restart VirtuFold without administrator privileges before opening a terminal.');}
}
export class CloudShell{
 tickets=new Map();sessions=new Set();
 constructor({origin,ownerKey,root=defaultWorkspace(),spawn,toolRoot=tools,discoverLts=ubuntuLts}){Object.assign(this,{origin,ownerKey,root,spawn,toolRoot,discoverLts});this.websockets=new WebSocketServer({noServer:true,maxPayload:32768,perMessageDeflate:false});}
 async open(req){
  if(req.method!=='POST'||req.headers.origin!==this.origin||req.headers.host!==new URL(this.origin).host||req.headers['x-virtufold-key']!==this.ownerKey||req.headers['x-virtufold-token']!==this.ownerKey)throw operationError('denied','Only the local owner may open the terminal.');
  await assertOrdinaryUser();
  let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>32768)throw Error('Shell request too large');}
  const {sample,workspace,terminal=true,variables}=JSON.parse(body||'{}');if(typeof terminal!=='boolean')throw Error('Invalid terminal option');if(sample!==undefined&&!samples.includes(sample))throw Error('Choose a bundled sample.');
  if(variables!==undefined){
   const allowed=sample==='two-vm-lab'?['ssh_public_key','accelerator']:['network-vm','vm-with-devices'].includes(sample)?['iso_path','accelerator']:[];
   if(!sample||!variables||typeof variables!=='object'||Array.isArray(variables)||Object.entries(variables).some(([key,value])=>!allowed.includes(key)||typeof value!=='string'||value.length>16384))throw Error('Invalid sample variables');
   if(variables.accelerator&&!['tcg','kvm','hvf','whpx'].includes(variables.accelerator))throw Error('Choose a supported accelerator');
   if(variables.ssh_public_key){const key=ssh2.utils.parseKey(variables.ssh_public_key);if(key instanceof Error||key.isPrivateKey()||/[\r\n]/.test(variables.ssh_public_key))throw Error('Provide one SSH public key, never a private key');}
  }
  for(const [key,ticket]of this.tickets)if(ticket.expires<=Date.now())this.tickets.delete(key);
  if(terminal&&this.sessions.size+this.tickets.size>=4)throw operationError('conflict','Close an existing terminal before opening another.');
  await mkdir(this.root,{recursive:true,mode:0o700});if((await lstat(this.root)).isSymbolicLink())throw Error('Terminal workspace cannot be a symlink.');
  let cwd=this.root;
  if(workspace!==undefined){if(typeof workspace!=='string'||!(/^(network-only|network-vm|two-vm-lab|vm-with-devices)-[a-f0-9-]{36}$/.test(workspace)||workspace===''))throw Error('Invalid workspace');cwd=path.join(this.root,workspace);if(!(await lstat(cwd)).isDirectory()||(await lstat(cwd)).isSymbolicLink())throw Error('Invalid workspace directory');}
  if(sample!==undefined&&workspace!==undefined)throw Error('Choose a sample or an existing workspace');
  const image=sample==='two-vm-lab'?await this.discoverLts():null;
  if(sample){cwd=path.join(this.root,sample+'-'+randomUUID());await mkdir(cwd,{mode:0o700});await cp(path.join(this.toolRoot,'examples',sample),cwd,{recursive:true,errorOnExist:false,force:false});await cp(path.join(this.toolRoot,'examples/README.md'),path.join(cwd,'README.md'),{errorOnExist:true,force:false});}
  if(variables)await writeFile(path.join(cwd,'terraform.tfvars.json'),JSON.stringify(variables,null,2)+'\n',{flag:'wx',mode:0o600});
  if(image)await writeFile(path.join(cwd,'ubuntu-lts.auto.tfvars.json'),JSON.stringify({image_url:image.url,image_sha256:image.sha256},null,2)+'\n',{flag:'wx',mode:0o600});
  const config=path.join(cwd,'.virtufold-tofurc');
  const mirror=path.join(this.toolRoot,'providers');
  // Only our provider uses this mirror; other providers remain explicit registry installs.
  const hcl=`provider_installation {\n filesystem_mirror {\n path = ${JSON.stringify(mirror)}\n include = ["registry.opentofu.org/codedriverepeat/virtufold"]\n }\n direct {\n exclude = ["registry.opentofu.org/codedriverepeat/virtufold"]\n }\n}\n`;
  await writeFile(config,hcl,{mode:0o600,flag:'wx'}).catch(async e=>{
   if(e.code!=='EEXIST')throw e;const stat=await lstat(config);if(stat.isSymbolicLink()||!stat.isFile())throw Error('CLI config must be a regular file.');
   const previous=await readFile(config,'utf8'),generatedPath=previous.match(/\n path = (".*")\n/);
   // Refresh only our generated mirror path after an app upgrade; preserve custom CLI configuration.
   if(previous!==hcl&&generatedPath&&previous===hcl.replace(JSON.stringify(mirror),()=>generatedPath[1])){const staging=config+'.'+randomUUID()+'.tmp';await writeFile(staging,hcl,{mode:0o600,flag:'wx'});await rename(staging,config);}
  });
  let providerAvailable=true;try{await access(mirror);}catch{providerAvailable=false;}
  const environment=terminalEnvironment(this.toolRoot);
  const tofuAvailable=await execute('tofu',['version'],{env:environment,timeout:5000,windowsHide:true,maxBuffer:8192}).then(()=>true,()=>false);
  const ticket=terminal?randomBytes(32).toString('hex'):null;if(ticket)this.tickets.set(ticket,{cwd,config,environment,expires:Date.now()+30000});
  return {socket:ticket?'/api/shell/socket?ticket='+ticket:null,workspaceId:cwd===this.root?'':path.basename(cwd),workspace:cwd,providerAvailable,tofuAvailable,...(image?{image}: {})};
 }
 attach(server){server.on('upgrade',(req,socket,head)=>{void this.upgrade(req,socket,head);});}
 async upgrade(req,socket,head){
  const deny=()=>{if(!socket.destroyed&&!socket.writableEnded)socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');};socket.on('error',()=>socket.destroy());
  try{
   const url=new URL(req.url,this.origin);if(url.pathname!=='/api/shell/socket')return;
   const key=url.searchParams.get('ticket'),ticket=this.tickets.get(key);this.tickets.delete(key);
   if(req.headers.origin!==this.origin||req.headers.host!==new URL(this.origin).host||!ticket||ticket.expires<=Date.now()||this.sessions.size>=4)return deny();
   const spawn=this.spawn??(await import('node-pty')).spawn;
   this.websockets.handleUpgrade(req,socket,head,ws=>{
    let terminal,timer;const session={ws,kill:()=>terminal?.kill()};this.sessions.add(session);
    const finish=()=>{clearInterval(timer);this.sessions.delete(session);terminal?.kill();};ws.once('close',finish);ws.on('error',()=>ws.close());
    try{
     const shell=process.platform==='win32'?'powershell.exe':process.platform==='darwin'?'/bin/zsh':'/bin/bash',args=process.platform==='win32'?['-NoLogo','-NoProfile']:process.platform==='darwin'?['-f','-i']:['--noprofile','--norc','-i'];
     terminal=spawn(shell,args,{name:'xterm-256color',cols:100,rows:24,cwd:ticket.cwd,env:{...ticket.environment,TERM:'xterm-256color',VIRTUFOLD_ENDPOINT:this.origin,VIRTUFOLD_TOKEN:this.ownerKey,TF_CLI_CONFIG_FILE:ticket.config,TF_IN_AUTOMATION:'1'}});
     terminal.onData(data=>{if(ws.readyState!==1)return;if(ws.bufferedAmount>1024*1024)terminal.pause();ws.send(data);});
     timer=setInterval(()=>{if(ws.bufferedAmount<65536)terminal.resume();},100);timer.unref();
     terminal.onExit(({exitCode})=>{if(ws.readyState===1){ws.send(`\r\n[Shell exited: ${exitCode}]\r\n`);ws.close(1000,'Shell exited');}});
     ws.on('message',data=>{try{const message=JSON.parse(data.toString());if(message.type==='input'&&typeof message.data==='string'&&message.data.length<=16384)terminal.write(message.data);else if(message.type==='resize'&&Number.isInteger(message.cols)&&Number.isInteger(message.rows)&&message.cols>=20&&message.cols<=400&&message.rows>=5&&message.rows<=200)terminal.resize(message.cols,message.rows);else ws.close(1008,'Invalid terminal input');}catch{ws.close(1008,'Invalid terminal input');}});
    }catch{ws.close(1011,'Could not start the user shell');}
   });
  }catch{deny();}
 }
 close(){this.tickets.clear();for(const session of this.sessions){session.kill();session.ws.terminate();}this.websockets.close();}
}
