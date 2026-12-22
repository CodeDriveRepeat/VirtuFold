import {viewerTunnel} from './ssh-viewer-tunnel.mjs';
// Opt-in native Windows acceptance. Real service, supervisor, QEMU and noVNC;
// isolated home, disconnected NIC, blank owned disk, no guest OS installation.
import assert from 'node:assert/strict';
import {fork,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {mkdir,writeFile,readFile,access} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
import {chromium} from 'playwright';
assert.equal(process.platform,'win32');
const runtime=path.resolve(process.argv[2]??''),root=path.resolve('test-evidence','browser-console-'+randomUUID());await mkdir(root,{recursive:true});
const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
const base='http://127.0.0.1:'+port,run=promisify(execFile),powershell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
const env={...process.env,VIRTUFOLD_QEMU_DIR:runtime,VIRTUFOLD_PORT:String(port),VIRTUFOLD_TEST_HOME:root,PSModulePath:path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/Modules')};
const service=fork(new URL('../scripts/serve.mjs',import.meta.url),[],{env,execArgv:['--import',new URL('./fixtures/native-browser.mjs',import.meta.url).href],stdio:['ignore','ignore','pipe','ipc'],windowsHide:true});
const exited=once(service,'exit');let stderr='';service.stderr.on('data',bytes=>stderr=(stderr+bytes).slice(-4096));
const result={root,host:'Windows',runtime,guestNetwork:'Offline',apiMocked:false,guestOsBooted:false,localNativeConsole:false,hostBrowserConsole:false,separateViewerConsole:false,viewerManagementDenied:false,revocation:false,physicalRemoteComputerVerified:false};
let key,id,browser,remoteBrowser,tunnel;
async function api(url,body){const response=await fetch(base+url,{...(body?{method:'POST',body:JSON.stringify(body)}:{}),headers:{'X-VirtuFold-Key':key,'X-VirtuFold-Token':key,Origin:base,'Content-Type':'application/json'}});const data=await response.json();if(!response.ok)throw Error(data.error);return data;}
async function connected(page){await page.getByRole('status').filter({hasText:/^Connected$/}).waitFor({timeout:30000});await page.waitForFunction(()=>{const canvas=document.querySelector('.console-screen canvas');if(!canvas?.width)return false;return canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some((value,index)=>index%4!==3&&value>20);},{},{timeout:20000});}
try{
 const [{launchUrl}]=await Promise.race([once(service,'message'),exited.then(()=>{throw Error(stderr||'Service exited');})]);key=new URL(launchUrl).hash.slice(1);assert.match(key,/^[a-f0-9]{64}$/);
 const inventory=await api('/api/host/inventory');assert.ok(inventory.accelerators.some(a=>a.id==='whpx'&&a.available),'WHPX must actually initialize');
 const iso=path.join(root,'fixture.iso'),bytes=Buffer.alloc(65536);bytes.write('CD001',32769);await writeFile(iso,bytes);
 ({id}=await api('/api/persistent-vms',{name:'BrowserConsoleSmoke',guestProfile:'linux-bios',iso,cpu:1,ram:512,size:1,network:'Offline',accelerator:'whpx'}));
 await api('/api/persistent-vms/'+id+'/eject',{});await api('/api/persistent-vms/'+id+'/start',{});
 const rows=await api('/api/persistent-vms');const vm=rows.find(row=>row.id===id);assert.equal(vm.state,'running');assert.equal(vm.remoteConsoleAvailable,true,'QEMU remote display must initialize');assert.ok(vm.hardware.nics.every(nic=>nic.network==='Offline'));
 browser=await chromium.launch({headless:true});const owner=await browser.newPage({viewport:{width:1400,height:1000}});await owner.goto(launchUrl);await owner.getByRole('button',{name:'Virtual Machines',exact:true}).click();await owner.getByRole('button',{name:'BrowserConsoleSmoke',exact:true}).click();
 const menu=owner.getByRole('navigation',{name:'BrowserConsoleSmoke sections'});
 for(const name of ['Open console','Open desktop']){const response=owner.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/console'));await menu.getByRole('button',{name,exact:true}).click();assert.equal((await response).ok(),true);}
 result.localNativeConsole=true;
 await menu.getByRole('button',{name:'Connect',exact:true}).click();await connected(owner);result.hostBrowserConsole=true;await owner.screenshot({path:path.join(root,'host-console.png'),fullPage:true});
 await owner.getByRole('button',{name:'Generate viewing link',exact:true}).click();const link=owner.getByLabel('Private viewing link',{exact:true});await link.waitFor();const viewerUrl=await link.inputValue(),viewerKey=new URL(viewerUrl).hash.slice(1);
 if(process.argv.includes('--ssh'))tunnel=await viewerTunnel(root,port);
 remoteBrowser=await chromium.launch({headless:true,...(tunnel?{proxy:{server:tunnel.proxy},args:['--proxy-bypass-list=<-loopback>']}: {})});
 const remoteContext=await remoteBrowser.newContext({viewport:{width:1100,height:850}}),remote=await remoteContext.newPage();await remote.goto(viewerUrl);await connected(remote);result.separateViewerConsole=true;if(tunnel){assert.ok(tunnel.forwards>0,'Viewer must cross the authenticated SSH tunnel');result.sshTunnelVerified=true;}await remote.screenshot({path:path.join(root,'viewer-console.png'),fullPage:true});
 for(const url of ['/api/host/inventory','/api/persistent-vms/'+id+'/shutdown']){const response=await fetch(base+url,{method:url.includes('shutdown')?'POST':'GET',headers:{'X-VirtuFold-Key':viewerKey,'X-VirtuFold-Token':viewerKey,Origin:base}});assert.equal(response.status,403);}result.viewerManagementDenied=true;
 await owner.getByRole('button',{name:'Revoke viewing links',exact:true}).click();await remote.getByRole('status').filter({hasText:/^Disconnected$/}).waitFor({timeout:10000});result.revocation=true;assert.equal(await owner.getByRole('status').filter({hasText:/^Connected$/}).count(),1);
 console.log(JSON.stringify({root,localNativeConsole:true,hostBrowserConsole:true,separateViewerConsole:true,guestNetwork:'Offline',viewerManagementDenied:true,revocation:true}));
}catch(error){result.error=String(error.stack??error).replace(/[a-f0-9]{64}/gi,'[redacted]');process.exitCode=1;console.error(result.error);}
finally{
 await remoteBrowser?.close();await tunnel?.close();await browser?.close();
 if(id){
  // The blank firmware guest cannot handle ACPI shutdown. Stop only its exact
  // UUID, runtime path and owned supervisor; never kill QEMU by executable name.
  const script=`$ErrorActionPreference='Stop'; $all=@(Get-CimInstance Win32_Process); $owned=@($all|Where-Object {$_.Name -eq 'qemu-system-x86_64.exe' -and $_.CommandLine -match '(?:^|\\s)-uuid\\s+"?${id}(?:"|\\s|$)'}); if($owned.Count -gt 1){throw 'Ambiguous guest ownership'}; foreach($guest in $owned){$parent=$all|Where-Object ProcessId -eq $guest.ParentProcessId;if($guest.ExecutablePath -ne '${path.join(runtime,'qemu-system-x86_64.exe').replaceAll("'","''")}' -or !$parent.CommandLine.Contains('${path.resolve('scripts/supervisor.mjs').replaceAll("'","''")}')){throw 'Guest ownership mismatch'};$process=Get-Process -Id $guest.ProcessId;Stop-Process -Id $guest.ProcessId -Force;if(!$process.WaitForExit(10000)){throw 'Owned guest did not stop'}}`;
  try{await run(powershell,['-NoProfile','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{env,windowsHide:true,timeout:20000});for(let attempt=0;attempt<30;attempt++){try{await access(path.join(root,'VMs/VirtuFold',id,'running.lock'));await delay(100);}catch{break;}}await api('/api/persistent-vms/'+id+'/remove',{});result.ownedVmRemoved=true;}
  catch(error){result.cleanupError=String(error.message);process.exitCode=1;}
 }
 if(service.exitCode===null)service.kill();await exited;
 await writeFile(path.join(root,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({root,passed:!process.exitCode,ownedVmRemoved:result.ownedVmRemoved}));
}
