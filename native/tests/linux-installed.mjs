// Explicit native installed-app acceptance on Linux/macOS; disposable ordinary-user HOME.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile,readFile,readdir,readlink,access,realpath} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {createServer} from 'node:net';
import path from 'node:path';
import {hostIdentity} from './host-identity.mjs';
import {chromium} from '../../apps/desktop/node_modules/playwright/index.mjs';
assert.ok(['linux','darwin'].includes(process.platform));assert.notEqual(process.getuid(),0);
const home=process.env.HOME;assert.ok(home.includes('virtufold-linux-qualification-20261221/home')||home.startsWith('/tmp/virtufold-macos-accept-'));
const evidence=path.join(home,'evidence');await mkdir(evidence,{recursive:true});
const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(r=>reservation.close(r));
const base='http://127.0.0.1:'+port;
const mac=process.platform==='darwin';
const app='/Applications/VirtuFold.app/Contents';
const hook=path.join(home,'browser-hook.mjs');
if(mac)await writeFile(hook,`import cp from 'node:child_process';import {promisify} from 'node:util';import {syncBuiltinESMExports} from 'node:module';import {writeFile} from 'node:fs/promises';const original=cp.execFile;const replacement=(...args)=>original(...args);replacement[promisify.custom]=async(binary,args,options)=>{if(binary==='open'){await writeFile(process.env.VIRTUFOLD_ACCEPT_HOME+'/launch.private.json',JSON.stringify({url:args[0]}),{mode:0o600});return {stdout:'',stderr:''};}return promisify(original)(binary,args,options);};cp.execFile=replacement;syncBuiltinESMExports();`);
const service=spawn(mac?app+'/MacOS/VirtuFold':'/usr/bin/virtufold',mac?[]:['--backend=direct','--no-open'],{env:{...process.env,VIRTUFOLD_PORT:String(port),DISPLAY:'',WAYLAND_DISPLAY:'',...(mac?{VIRTUFOLD_ACCEPT_HOME:home,NODE_OPTIONS:'--import '+hook}:{})},stdio:['ignore','pipe','pipe']});
const exited=once(service,'exit');let diagnostic='',ready=false;service.stdout.on('data',()=>{ready=true;});service.stderr.on('data',b=>diagnostic=(diagnostic+b).slice(-4096));
const osIdentity=await hostIdentity();
const result={host:osIdentity.prettyName+' '+osIdentity.kernel+' '+osIdentity.architecture,os:osIdentity,backend:'direct-qemu',installedLauncher:true,guestOsBooted:false,physicalRemoteComputerVerified:false};
let token,browser,id,vnet,nic,disk;
async function api(route,body){const response=await fetch(base+route,{...(body?{method:'POST',body:JSON.stringify(body)}:{}),headers:{Origin:base,'Content-Type':'application/json','X-VirtuFold-Key':token??'','X-VirtuFold-Token':token??''}});const data=await response.json();assert.ok(response.ok,data.error);return data;}
async function stopOwned(key){
 if(mac){const {execFile}=await import('node:child_process');const {promisify}=await import('node:util');const exec=promisify(execFile);const all=(await exec('/bin/ps',['-ww','-axo','pid=,ppid=,command='])).stdout.split('\n').map(line=>line.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/)).filter(Boolean);const matches=all.filter(row=>row[3].startsWith(app+'/Resources/qemu/qemu-system-x86_64 ')&&new RegExp('(?:^|\\s)-uuid\\s+'+key+'(?:\\s|$)').test(row[3]));assert.ok(matches.length<=1);for(const row of matches){const parent=all.find(p=>p[1]===row[2]);assert.ok(parent?.[3].includes(app+'/Resources/scripts/supervisor.mjs'));const now=(await exec('/bin/ps',['-ww','-p',row[1],'-o','command='])).stdout.trim();assert.equal(now,row[3]);process.kill(Number(row[1]),'SIGTERM');}for(let i=0;i<100;i++){try{await access(path.join(home,'VMs/VirtuFold',key,'running.lock'));await delay(100);}catch{return;}}throw Error('Owned supervisor did not release lock');}
 const executable=await realpath('/opt/virtufold/qemu/qemu-system-x86_64').catch(()=>realpath('/usr/bin/qemu-system-x86_64'));
 const matches=[];
 for(const pid of await readdir('/proc')){if(!/^\d+$/.test(pid))continue;try{const args=(await readFile('/proc/'+pid+'/cmdline')).toString().split('\0');if(args[args.indexOf('-uuid')+1]===key&&args.includes('-uuid'))matches.push({pid,args});}catch{}}
 assert.ok(matches.length<=1,'Ambiguous exact VM process');
 for(const item of matches){assert.equal(await readlink('/proc/'+item.pid+'/exe'),executable);const before=await readFile('/proc/'+item.pid+'/stat','utf8'),ppid=before.slice(before.lastIndexOf(')')+2).split(' ')[1];const parent=(await readFile('/proc/'+ppid+'/cmdline')).toString();assert.ok(parent.includes('/opt/virtufold/scripts/supervisor.mjs'));assert.equal(await readFile('/proc/'+item.pid+'/stat','utf8').then(s=>s.slice(s.lastIndexOf(')')+2).split(' ')[19]),before.slice(before.lastIndexOf(')')+2).split(' ')[19]);process.kill(Number(item.pid),'SIGTERM');}
 for(let i=0;i<100;i++){try{await access(path.join(home,'VMs/VirtuFold',key,'running.lock'));await delay(100);}catch{return;}}
 throw Error('Owned supervisor did not release its lock.');
}
try{
 const sourceRoot=new URL('../../apps/desktop/',import.meta.url);let installedFiles=0;
 const compare=async(source,target)=>{for(const entry of await readdir(source,{withFileTypes:true})){if(entry.name==='__pycache__'||/\.py[co]$/.test(entry.name))continue;const from=new URL(entry.name+(entry.isDirectory()?'/':''),source);const to=path.join(target,entry.name);if(entry.isDirectory())await compare(from,to);else if(entry.isFile()){assert.ok((await readFile(to)).equals(await readFile(from)),'Installed file mismatch: '+entry.name);installedFiles++;}else throw Error('Unexpected source link');}};
 for(const folder of ['scripts','dist','node_modules/ws'])await compare(new URL(folder+'/',sourceRoot),path.join(mac?app+'/Resources':'/opt/virtufold',folder));
 await compare(new URL('../../docs/user/',import.meta.url),path.join(mac?app+'/Resources':'/opt/virtufold',mac?'user':'help'));result.installedFilesVerified=installedFiles;
 if(!ready)await Promise.race([once(service.stdout,'data'),exited.then(()=>{throw Error(diagnostic);})]);if(mac){for(let i=0;i<100;i++){try{token=new URL(JSON.parse(await readFile(path.join(home,'launch.private.json'),'utf8')).url).hash.slice(1);break;}catch{await delay(100);}}}else({token}=await api('/api/session'));assert.match(token,/^[a-f0-9]{64}$/);
 const inventory=await api('/api/host/inventory');assert.equal(inventory.direct,true);assert.equal(inventory.capabilities.consoleMode,'browser');assert.equal(inventory.nativeTpm.available,true,inventory.nativeTpm.reason);assert.equal(inventory.firmware.available,true,inventory.firmware.reason);result.qemu=inventory.accelerators;result.swtpmDetected=true;
 const iso=path.join(home,'installer.iso'),bytes=Buffer.alloc(65536);bytes.write('CD001',32769);await writeFile(iso,bytes);
 ({id:vnet}=await api('/api/host/vnet',{name:'InstallerLab',cidr:'10.77.0.0/16'}));assert.ok(vnet);
 ({id:nic}=await api('/api/host/nic',{name:'InstallerNic',model:'e1000e',network:'Offline'}));
 ({name:disk}=await api('/api/host/disk',{size:1}));assert.ok(disk);
 ({id}=await api('/api/persistent-vms',{name:'InstalledLinuxHost',guestProfile:'windows10-uefi',iso,cpu:2,ram:2048,size:32,network:'Offline',accelerator:'tcg'}));
 result.ownedVmId=id;
 let vm=(await api('/api/persistent-vms')).find(v=>v.id===id);
 await api('/api/persistent-vms/'+id+'/configure',{cpu:2,ram:2048,rdpPort:null,hardware:{...vm.hardware,tpm:'tpm-crb'}});
 const state=await readFile(path.join(home,'VMs/VirtuFold',id,'tpm-state/tpm2-00.permall'));assert.ok(state.length);
 await api('/api/host/attach-nic',{id,nicId:nic});await api('/api/host/attach',{id,name:disk});
 await api('/api/persistent-vms/'+id+'/eject',{});await api('/api/persistent-vms/'+id+'/start',{});result.uefiTpmGuestStarted=true;
 vm=(await api('/api/persistent-vms')).find(v=>v.id===id);assert.equal(vm.remoteConsoleAvailable,true);assert.equal(vm.hardware.nics.length,2);result.hardwareAttachments=true;
 browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1360,height:980}});await page.goto(base+(mac?'/#'+token:''));await page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'InstalledLinuxHost',exact:true}).click();await page.getByRole('navigation',{name:'InstalledLinuxHost sections'}).getByRole('button',{name:'Connect',exact:true}).click();
 await page.getByRole('status').filter({hasText:/^Connected$/}).waitFor({timeout:30000});await page.waitForFunction(()=>{const c=document.querySelector('.console-screen canvas');return c?.width&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4!==3&&v>20);},{},{timeout:30000});
 await page.getByRole('button',{name:'Wake display',exact:true}).click();result.wakeDisplay=true;
 await page.getByRole('button',{name:'Reconnect console',exact:true}).click();await page.getByRole('status').filter({hasText:/^Connected$/}).waitFor({timeout:30000});
 await page.waitForFunction(()=>{const c=document.querySelector('.console-screen canvas');return c?.width&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4!==3&&v>20);},{},{timeout:30000});await delay(5000);result.reconnect=true;
 await page.screenshot({path:path.join(evidence,'installed-linux-console.png'),fullPage:true});result.browserPixels=true;
 await page.getByRole('button',{name:'Generate viewing link',exact:true}).click();const url=await page.getByLabel('Private viewing link',{exact:true}).inputValue();const viewer=await browser.newPage();await viewer.goto(url);await viewer.getByRole('status').filter({hasText:/^Connected$/}).waitFor({timeout:30000});result.separateViewer=true;
 const key=new URL(url).hash.slice(1);assert.equal((await fetch(base+'/api/host/inventory',{headers:{'X-VirtuFold-Key':key,Origin:base}})).status,mac?403:200,'Linux UID authority is retained; native viewers have no management authority');
 await page.getByRole('button',{name:'Revoke viewing links',exact:true}).click();await viewer.getByRole('status').filter({hasText:/^Disconnected$/}).waitFor({timeout:10000});result.revocation=true;
 await stopOwned(id);await api('/api/persistent-vms/'+id+'/start',{});result.persistentTpmRestart=true;await stopOwned(id);
 await api('/api/persistent-vms/'+id+'/remove',{});id=null;
 const after=await api('/api/host/inventory');assert.ok(after.networkInterfaces.some(n=>n.id===nic));assert.ok(after.volumes.some(d=>d.name===disk));result.independentResourcesRetained=true;
 await api('/api/host/remove-nic',{nicId:nic});nic=null;await api('/api/host/remove-disk',{name:disk});disk=null;await api('/api/host/remove-vnet',{id:vnet});vnet=null;
 result.passed=true;
}catch(error){result.error=String(error.stack??error).replace(/[a-f0-9]{64}/gi,'[redacted]');process.exitCode=1;}
finally{
 await browser?.close();if(id)try{await stopOwned(id);await api('/api/persistent-vms/'+id+'/remove',{});}catch(error){result.cleanupError=error.message;process.exitCode=1;}
 for(const [action,body] of [[nic&&'remove-nic',{nicId:nic}],[disk&&'remove-disk',{name:disk}],[vnet&&'remove-vnet',{id:vnet}]])if(action)try{await api('/api/host/'+action,body);}catch{}
 service.kill();await exited;await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}
