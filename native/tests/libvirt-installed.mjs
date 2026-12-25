// Native installed-libvirt console check against a manually seeded, exact-owned blank guest.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {hostIdentity} from './host-identity.mjs';
import {chromium} from '../../apps/desktop/node_modules/playwright/index.mjs';
assert.equal(process.platform,'linux');assert.notEqual(process.getuid(),0);const id=process.argv[2];assert.match(id,/^[a-f0-9-]{36}$/);const exec=promisify(execFile);
const home=process.env.HOME;assert.ok(home.includes('virtufold-linux-qualification-20261221/home'));const evidence=path.join(home,'libvirt-evidence');await mkdir(evidence,{recursive:true});
const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(r=>reservation.close(r));const base='http://127.0.0.1:'+port;
const service=spawn('/usr/bin/virtufold',['--no-open'],{env:{...process.env,VIRTUFOLD_PORT:String(port)},stdio:['ignore','pipe','pipe']});const exited=once(service,'exit');let stderr='';service.stderr.on('data',b=>stderr=(stderr+b).slice(-2048));let token,browser;
const osIdentity=await hostIdentity();
const result={host:osIdentity.prettyName+' '+osIdentity.kernel+' '+osIdentity.architecture,os:osIdentity,backend:'libvirt',installedLauncher:true,guestOsBooted:false,physicalRemoteComputerVerified:false};
async function api(route,body){const r=await fetch(base+route,{...(body?{method:'POST',body:JSON.stringify(body)}:{}),headers:{Origin:base,'X-VirtuFold-Key':token??'','X-VirtuFold-Token':token??'','Content-Type':'application/json'}});const data=await r.json();assert.ok(r.ok,data.error);return data;}
try{
 await Promise.race([once(service.stdout,'data'),exited.then(()=>{throw Error(stderr);})]);({token}=await api('/api/session'));
 await api('/api/persistent-vms/'+id+'/configure-console',{});const xml=(await exec('/usr/bin/virsh',['-c','qemu:///system','dumpxml',id])).stdout;assert.match(xml,/<graphics[^>]*type=['"]vnc['"]/);assert.match(xml,/<listen type=['"]none['"]/);result.legacyConsoleConfigured=true;
 assert.match(xml,/<input[^>]*type=['"]tablet['"]/);result.absolutePointer=true;
 await api('/api/persistent-vms/'+id+'/start',{});
 const vm=(await api('/api/persistent-vms')).find(v=>v.id===id);assert.equal(vm.remoteConsoleAvailable,true);
 browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1360,height:980}});await page.goto(base);await page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'LibvirtConsoleFixture',exact:true}).click();await page.getByRole('navigation',{name:'LibvirtConsoleFixture sections'}).getByRole('button',{name:'Connect',exact:true}).click();await page.getByRole('status').filter({hasText:/^Connected$/}).waitFor({timeout:30000});await page.waitForFunction(()=>{const c=document.querySelector('.console-screen canvas');return c?.width&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4!==3&&v>20);},{},{timeout:30000});await page.screenshot({path:path.join(evidence,'installed-libvirt-console.png'),fullPage:true});result.browserPixels=true;
 await page.getByRole('button',{name:'Wake display',exact:true}).click();result.wakeDisplay=true;
 await page.getByRole('button',{name:'Reconnect console',exact:true}).click();await page.getByRole('status').filter({hasText:/^Connected$/}).waitFor({timeout:30000});result.reconnect=true;
 await page.getByRole('button',{name:'Generate viewing link',exact:true}).click();const url=await page.getByLabel('Private viewing link',{exact:true}).inputValue();const viewer=await browser.newPage();await viewer.goto(url);await viewer.getByRole('status').filter({hasText:/^Connected$/}).waitFor({timeout:30000});result.separateViewer=true;
 await page.getByRole('button',{name:'Revoke viewing links',exact:true}).click();await viewer.getByRole('status').filter({hasText:/^Disconnected$/}).waitFor({timeout:10000});result.revocation=true;result.passed=true;
}catch(error){result.error=String(error.stack??error).replace(/[a-f0-9]{64}/gi,'[redacted]');process.exitCode=1;}
finally{await browser?.close();service.kill();await exited;await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));}
