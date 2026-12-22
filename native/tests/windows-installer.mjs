import {verifyInstalledConsole} from './installed-console.mjs';
// Explicit opt-in acceptance: runs real per-user Setup/uninstall and the installed
// Start menu shortcut. A test loader isolates VM storage and hands the browser URL
// to Playwright instead of opening the user's default browser. APIs are not mocked.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile,writeFile,readdir,lstat,access} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {chromium} from '../../apps/desktop/node_modules/playwright/index.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),run=promisify(execFile);
assert.equal(process.platform,'win32');
const candidate=path.resolve(process.argv[2]??'');
assert.equal(path.dirname(candidate),path.join(root,'apps/desktop/installers'));
assert.equal((await lstat(candidate)).isSymbolicLink(),false);
const metadata=JSON.parse((await readFile(path.join(candidate,'windows-candidate.json'),'utf8')).replace(/^\uFEFF/,''));
const installers=(await readdir(candidate)).filter(name=>/^VirtuFold-[0-9]+\.[0-9]+\.[0-9]+-(?:alpha|beta|rc)\.[0-9]+-Windows-x64\.exe$/.test(name));assert.equal(installers.length,1);const installer=path.join(candidate,installers[0]);
const hash=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
assert.equal(await hash(installer),metadata.installerSha256.toLowerCase());
const payload=path.resolve(process.argv[3]??'');
assert.equal(path.dirname(path.dirname(payload)),path.join(root,'apps/desktop/test-evidence'));
const extracted=JSON.parse(await readFile(path.join(path.dirname(payload),'result.json'),'utf8'));
assert.equal(extracted.installerSha256,metadata.installerSha256.toLowerCase());assert.equal(extracted.candidate,candidate);
const evidence=path.join(root,'apps/desktop/test-evidence','windows-installer-'+randomUUID());await mkdir(evidence);
const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
await writeFile(path.join(evidence,'request.json'),JSON.stringify({installer,installerSha256:metadata.installerSha256.toLowerCase(),port,enableSsh:process.argv.includes('--ssh-install')},null,2));
await writeFile(path.join(evidence,'capture-hook.mjs'),`
import os from 'node:os';import childProcess from 'node:child_process';import {promisify} from 'node:util';import {syncBuiltinESMExports} from 'node:module';import {writeFile,mkdir} from 'node:fs/promises';import path from 'node:path';
const evidence=process.env.VIRTUFOLD_INSTALL_TEST_EVIDENCE;if(!evidence)throw Error('Missing owned test context');
if(process.execPath.toLowerCase()!==path.join(evidence,'application/node.exe').toLowerCase())throw Error('Wrong installed executable');
const startedAt=new Date().toISOString();await mkdir(path.join(evidence,'home'),{recursive:true});os.homedir=()=>path.join(evidence,'home');
const original=childProcess.execFile;const intercepted=(...args)=>original(...args);
intercepted[promisify.custom]=async(binary,args,options)=>{if(binary==='rundll32'&&args[0]==='url.dll,FileProtocolHandler'){await writeFile(path.join(evidence,'launch.private.json'),JSON.stringify({pid:process.pid,startedAt,url:args[1]}),{flag:'wx',mode:0o600});return {stdout:'',stderr:''};}return promisify(original)(binary,args,options);};
childProcess.execFile=intercepted;syncBuiltinESMExports();
`);
const powershell=path.join(process.env.SystemRoot||'C:/Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
async function phase(action){const {stdout}=await run(powershell,['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(root,'native/tests/windows-installer.ps1'),'-Action',action,'-Evidence',evidence],{windowsHide:true,timeout:action==='install'&&process.argv.includes('--ssh-install')?1500000:240000,maxBuffer:1024*1024,env:{...process.env,PSModulePath:path.join(process.env.SystemRoot||'C:/Windows','System32/WindowsPowerShell/v1.0/Modules')}});console.log(stdout.trim());}
const result={evidence,installerSha256:metadata.installerSha256.toLowerCase(),setupExecuted:false,installedShortcutLaunched:false,updatedUiVerified:false,apiMocked:false,browserHandoffCaptured:true,defaultBrowserInteractionVerified:false,isolatedVmHome:true,guestBooted:false,uninstalled:false};
console.log(JSON.stringify({evidence,stage:'Running exact candidate Setup in isolated application directory'}));
let browser,installed=false,launched=false;
try{
 await phase('install');installed=true;result.setupExecuted=true;
 if(process.argv.includes('--ssh-install')){const ssh=JSON.parse((await readFile(path.join(evidence,'ssh-installed.json'),'utf8')).replace(/^\uFEFF/,''));assert.equal(ssh.status,'Running','Selected SSH task did not start sshd');assert.equal(ssh.startType,'Automatic');result.sshServiceConfigured=true;}
 let checked=0;
 async function compare(source,target){for(const entry of await readdir(source,{withFileTypes:true})){if(source===payload&&['ensure-rdp.ps1','ensure-ssh.ps1'].includes(entry.name))continue;assert.ok(entry.isFile()||entry.isDirectory());const from=path.join(source,entry.name),to=path.join(target,entry.name);if(entry.isDirectory())await compare(from,to);else{assert.equal(await hash(to),await hash(from),'Installed payload differs: '+entry.name);checked++;}}}
 await compare(payload,path.join(evidence,'application'));result.installedFilesVerified=checked;
 await phase('launch');
 let launch;const deadline=Date.now()+30000;
 while(Date.now()<deadline){try{launch=JSON.parse(await readFile(path.join(evidence,'launch.private.json'),'utf8'));break;}catch(error){if(error.code!=='ENOENT')throw error;}await delay(250);}
 assert.ok(launch,'Installed shortcut did not start the service/browser handoff');launched=true;result.installedShortcutLaunched=true;
 const url=new URL(launch.url);assert.equal(url.origin,'http://127.0.0.1:'+port);assert.match(url.hash,/^#[a-f0-9]{64}$/);
 browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1360,height:980}});
 const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message.replace(/[a-f0-9]{64}/gi,'[redacted]')));
 const started=[];page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.endsWith('/start'))started.push(true);});
 await page.goto(launch.url,{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();
 await page.getByRole('button',{name:'Create',exact:true}).waitFor({timeout:90000});
 assert.equal(await page.getByRole('table').count(),1,'The installed UI should use one VM inventory');
 await page.screenshot({path:path.join(evidence,'installed-inventory.png'),fullPage:true});
 await page.getByRole('button',{name:'Create',exact:true}).click();
 assert.equal(await page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button').count(),8);
 await page.getByLabel('VM name',{exact:true}).fill('InstallerUiSmoke');await page.getByLabel('Accelerator',{exact:true}).selectOption('tcg');
 await page.getByLabel('Virtual CPUs',{exact:true}).fill('1');await page.getByLabel('Memory (MiB)',{exact:true}).fill('512');
 const step=async name=>page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button',{name,exact:true}).click();
 await step('Disks');await page.getByLabel('System disk (GiB)',{exact:true}).fill('1');
 await step('Networking');await page.getByLabel('Virtual network',{exact:true}).selectOption('Offline');
 const iso=path.join(evidence,'fixture.iso'),bytes=Buffer.alloc(65536);bytes.write('CD001',32769);await writeFile(iso,bytes);
 await step('Installation');await page.getByLabel('Installer ISO',{exact:true}).fill(iso);
 await step('Review + create');await page.screenshot({path:path.join(evidence,'installed-review.png'),fullPage:true});
 const responsePromise=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname==='/api/persistent-vms',{timeout:90000});
 await page.getByRole('button',{name:'Create without starting',exact:true}).click();const created=await responsePromise;assert.equal(created.ok(),true,'Installed create API failed: '+await created.text());const vm=await created.json();assert.match(vm.id,/^[a-f0-9-]{36}$/);result.ownedVmId=vm.id;
 await page.getByRole('heading',{name:'InstallerUiSmoke',exact:true}).waitFor({timeout:90000});
 const menu=page.getByRole('navigation',{name:'InstallerUiSmoke sections'});
 for(const group of ['Connect','Networking','Settings'])assert.equal(await menu.locator('summary').filter({hasText:new RegExp('^'+group+'$')}).count(),1);
 await page.screenshot({path:path.join(evidence,'installed-vm-blade.png'),fullPage:true});
 await menu.getByRole('button',{name:'Configuration',exact:true}).click();await page.getByText('Edit hardware',{exact:true}).click();assert.equal(await page.getByRole('button',{name:'Save hardware',exact:true}).isEnabled(),true);
 assert.deepEqual(started,[],'The initial create-only workflow must not start a guest');assert.deepEqual(pageErrors,[]);
 if(process.argv.includes('--console')){result.guestBooted=true;result.guestOsBooted=false;result.console=await verifyInstalledConsole({page,evidence,port,id:vm.id,key:new URL(launch.url).hash.slice(1),phase});}
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Remove VM',exact:true}).click();await page.getByRole('heading',{name:'Virtual machines',exact:true}).waitFor({timeout:60000});
 await assert.rejects(access(path.join(evidence,'home/VMs/VirtuFold',vm.id)));
 assert.equal(await hash(iso),createHash('sha256').update(bytes).digest('hex'));
 result.updatedUiVerified=true;result.ownedVmCreatedAndRemoved=true;result.originalIsoPreserved=true;
 console.log(JSON.stringify({stage:'Installed shortcut, real API, create wizard and grouped VM blade passed',installedFiles:checked,guestBooted:result.guestBooted}));
}catch(error){result.error=String(error.stack??error).replace(/[a-f0-9]{64}/gi,'[redacted]');process.exitCode=1;console.error(result.error);}
finally{
 await browser?.close();
 if(launched&&process.argv.includes('--console')&&result.ownedVmId){try{await access(path.join(evidence,'home/VMs/VirtuFold',result.ownedVmId,'machine.json'));await phase('stop-guest');}catch(error){if(error.code!=='ENOENT'){result.guestCleanupError=String(error.message);process.exitCode=1;}}}
 if(launched){try{await phase('stop');}catch(error){result.stopError=String(error.message);process.exitCode=1;}}
 if(installed&&!result.stopError){try{await phase('uninstall');result.uninstalled=true;}catch(error){result.uninstallError=String(error.message);process.exitCode=1;}}
 await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({evidence,setupExecuted:result.setupExecuted,installedShortcutLaunched:result.installedShortcutLaunched,updatedUiVerified:result.updatedUiVerified,uninstalled:result.uninstalled,passed:!process.exitCode}));
}
