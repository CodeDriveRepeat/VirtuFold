import assert from 'node:assert/strict';
import {writeFile,access} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
import {chromium} from '../../apps/desktop/node_modules/playwright/index.mjs';
import {viewerTunnel} from '../../apps/desktop/tests/ssh-viewer-tunnel.mjs';
export async function verifyInstalledConsole({page,evidence,port,id,key,phase}){
 const base='http://127.0.0.1:'+port;let remoteBrowser,tunnel,started=false;
 const result={nativeConsole:false,hostBrowserConsole:false,sshViewerConsole:false,viewerManagementDenied:false,revocation:false,guestNetwork:'Offline',guestOsBooted:false,physicalRemoteComputerVerified:false};
 await writeFile(path.join(evidence,'owned-vm.json'),JSON.stringify({id}));
 async function connected(target){await target.getByRole('status').filter({hasText:/^Connected$/}).waitFor({timeout:30000});await target.waitForFunction(()=>{const c=document.querySelector('.console-screen canvas');return Boolean(c?.width)&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4!==3&&v>20);},{},{timeout:20000});}
 try{
  const menu=page.getByRole('navigation',{name:'InstallerUiSmoke sections'});await menu.getByRole('button',{name:'Installation media',exact:true}).click();await page.getByRole('button',{name:'Eject ISO',exact:true}).click();await page.getByRole('button',{name:'Start VM',exact:true}).waitFor({timeout:30000});
  started=true;await page.getByRole('button',{name:'Start VM',exact:true}).click();await page.getByRole('button',{name:'Shut down',exact:true}).waitFor({timeout:60000});
  await page.waitForFunction(()=>{const buttons=[...document.querySelectorAll('button')];return buttons.some(button=>button.textContent.trim()==='Open console'&&!button.disabled);},{},{timeout:60000});
  for(const name of ['Open console','Open desktop']){const response=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/console'),{timeout:30000});await menu.getByRole('button',{name,exact:true}).click();assert.equal((await response).ok(),true);}result.nativeConsole=true;
  await menu.getByRole('button',{name:'Connect',exact:true}).click();await connected(page);result.hostBrowserConsole=true;await page.screenshot({path:path.join(evidence,'installed-host-console.png'),fullPage:true});
  await page.getByRole('button',{name:'Generate viewing link',exact:true}).click();const input=page.getByLabel('Private viewing link',{exact:true});await input.waitFor();const url=await input.inputValue(),viewerKey=new URL(url).hash.slice(1);
  tunnel=await viewerTunnel(evidence,port);remoteBrowser=await chromium.launch({headless:true,proxy:{server:tunnel.proxy},args:['--proxy-bypass-list=<-loopback>']});const remote=await remoteBrowser.newPage({viewport:{width:1100,height:850}});await remote.goto(url);await connected(remote);assert.ok(tunnel.forwards>0);result.sshViewerConsole=true;await remote.screenshot({path:path.join(evidence,'installed-ssh-viewer.png'),fullPage:true});
  const denied=await fetch(base+'/api/persistent-vms/'+id+'/shutdown',{method:'POST',headers:{Origin:base,'X-VirtuFold-Key':viewerKey,'X-VirtuFold-Token':viewerKey}});assert.equal(denied.status,403);result.viewerManagementDenied=true;
  await page.getByRole('button',{name:'Revoke viewing links',exact:true}).click();await remote.getByRole('status').filter({hasText:/^Disconnected$/}).waitFor({timeout:10000});result.revocation=true;
  assert.equal(await page.getByRole('status').filter({hasText:/^Connected$/}).count(),1);
  return result;
 }finally{
  await remoteBrowser?.close();await tunnel?.close();
  if(started){await phase('stop-guest');for(let n=0;n<50;n++){try{await access(path.join(evidence,'home/VMs/VirtuFold',id,'running.lock'));await delay(100);}catch{break;}}await page.getByRole('button',{name:'Refresh VMs',exact:true}).click();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(button=>button.textContent.trim()==='Start VM'&&!button.disabled),{},{timeout:30000});}
 }
}
