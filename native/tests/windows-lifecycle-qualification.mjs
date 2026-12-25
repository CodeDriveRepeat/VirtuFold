// Exact-artifact native Windows CI qualification in a newly created standard
// account. Browser handoff is captured; HTTP APIs, installers and QEMU are real.
// A hosted Server runner is not a Windows 11/WHPX machine or a host reboot.
import assert from 'node:assert/strict';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile,writeFile,lstat,cp,copyFile,access} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileDigest,verifyUpdateBundle,createUpdateManifest} from '../../apps/desktop/scripts/update-manifest.mjs';
import {hostBootIdentity} from '../../apps/desktop/scripts/owned-lock.mjs';
import {installerState} from '../../apps/desktop/scripts/windows-installer-state.mjs';
const execute=promisify(execFile),request=JSON.parse(await readFile(process.argv[2],'utf8'));
assert.equal(process.platform,'win32');assert.match(process.env.USERNAME??'',/^vfqa[a-f0-9]{10}$/i);assert.match(request.sourceRevision,/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/);
const evidence=path.resolve(request.evidence),app=path.join(evidence,'application'),home=homedir(),powershell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
assert.match(path.basename(evidence),/^windows-native-[a-f0-9-]{36}$/);await mkdir(evidence,{recursive:true});
async function ps(script,env={}){return (await execute(powershell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from("$ErrorActionPreference='Stop'; "+script,'utf16le').toString('base64')],{timeout:90000,maxBuffer:1048576,windowsHide:true,env:{...process.env,...env}})).stdout.replace(/^\uFEFF/,'').trim();}
const facts=JSON.parse(await ps("$w=Get-CimInstance Win32_OperatingSystem;$i=[Security.Principal.WindowsIdentity]::GetCurrent();$p=[Security.Principal.WindowsPrincipal]::new($i);@{platform='win32';osCaption=$w.Caption;osVersion=$w.Version;buildNumber=$w.BuildNumber;architecture=$w.OSArchitecture;administrator=$p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator);sid=$i.User.Value}|ConvertTo-Json -Compress"));assert.equal(facts.administrator,false);
assert.equal(await ps("[bool](Test-Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\VirtuFold_is1')"),'False');
await assert.rejects(access(path.join(home,'VMs','VirtuFold')));
for(const [file,sha] of [[request.candidate,request.candidateSha256],[request.baseline,request.baselineSha256]])assert.equal(await fileDigest(file),sha);
const boot=await hostBootIdentity(),result={schemaVersion:1,kind:'windows-native-lifecycle',sourceRevision:request.sourceRevision,host:{...facts,bootIdentifier:boot},artifacts:{candidate:{path:path.basename(request.candidate),sha256:request.candidateSha256},baseline:{path:path.basename(request.baseline),sha256:request.baselineSha256},update:{path:path.basename(request.updateArchive),manifestSha256:request.updateManifestSha256}},checks:{},hostReboot:{qualified:false,beforeBootIdentifier:boot,afterBootIdentifier:null,reason:'Hosted qualification does not reboot its machine'},windows11Host:/Windows 11\b/.test(facts.osCaption),whpxQualified:false,guestOsBooted:false,defaultBrowserInteractionVerified:false,passed:false,errors:[],evidenceDir:evidence};
const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
const capture=path.join(evidence,'launch.private.json'),hook=path.join(evidence,'capture-browser.mjs');
await writeFile(hook,`import childProcess from 'node:child_process';import {promisify} from 'node:util';import {syncBuiltinESMExports} from 'node:module';import {writeFile,rename} from 'node:fs/promises';let sequence=0;const original=childProcess.execFile,intercepted=(...args)=>original(...args);intercepted[promisify.custom]=async(binary,args,options)=>{if(binary==='rundll32'&&args[0]==='url.dll,FileProtocolHandler'){const file=process.env.VIRTUFOLD_QA_CAPTURE;await writeFile(file+'.tmp',JSON.stringify({pid:process.pid,sequence:++sequence,url:args[1],startedAt:new Date().toISOString()}),{mode:0o600});await rename(file+'.tmp',file);return {stdout:'',stderr:''};}return promisify(original)(binary,args,options);};childProcess.execFile=intercepted;syncBuiltinESMExports();`);
const launchEnv={...process.env,VIRTUFOLD_PORT:String(port),VIRTUFOLD_QA_CAPTURE:capture,NODE_OPTIONS:'--import "'+pathToFileURL(hook).href+'"'};
let launch,session,qemu,installed=false;
async function registration(){return JSON.parse(await ps("Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\VirtuFold_is1'|Select-Object DisplayVersion,InstallLocation|ConvertTo-Json -Compress"));}
async function setup(file,name,refused=false,tasks=''){
 try{await execute(file,['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/SP-','/TASKS='+tasks,'/DIR='+app,'/LOG='+path.join(evidence,name+'.log')],{timeout:600000,maxBuffer:1048576,windowsHide:true,env:{...process.env,NODE_OPTIONS:''}});assert.equal(refused,false,'Setup unexpectedly accepted a live process');}
 catch(error){if(!refused)throw error;assert.ok(Number.isInteger(error.code)&&error.code>0&&!error.killed,'Expected an explicit setup refusal');assert.match(await readFile(path.join(evidence,name+'.log'),'utf8'),/application processes are still running|application binary is in use|own-account runtime has unresolved identity/i,'Setup must refuse because an application runtime is live');}
}
async function launchManager(){
 const before=launch;
 await ps("$shortcut=Join-Path ([Environment]::GetFolderPath('Programs')) 'VirtuFold.lnk';Start-Process -FilePath $shortcut -WindowStyle Hidden",launchEnv);
 const deadline=Date.now()+90000;
 while(Date.now()<deadline){try{const next=JSON.parse(await readFile(capture,'utf8'));if(!before||next.pid!==before.pid||next.sequence>before.sequence||next.url!==before.url){launch=next;const url=new URL(next.url);assert.equal(url.origin,'http://127.0.0.1:'+port);assert.match(url.hash,/^#[a-f0-9]{64}$/);session=await api('/api/session');return next;}}catch(error){if(error.code!=='ENOENT')throw error;}await delay(200);}
 throw Error('Installed shortcut did not complete authenticated browser handoff');
}
async function api(route,body){const origin='http://127.0.0.1:'+port,key=new URL(launch.url).hash.slice(1),response=await fetch(origin+route,{method:body===undefined?'GET':'POST',headers:{Origin:origin,'X-VirtuFold-Key':key,'X-VirtuFold-Token':session?.token??key,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(90000)});const value=await response.json();if(!response.ok)throw Error(route+': '+value.error);return value;}
async function stopManager(){
 if(!launch)return;try{await api('/api/application/quit',{});}catch{
  await ps("$p=Get-CimInstance Win32_Process -Filter ('ProcessId = '+$env:VF_QA_PID);if($p){if($p.ExecutablePath -ine (Join-Path $env:VF_QA_APP 'node.exe') -or !$p.CommandLine.Contains('serve.mjs')){throw 'Unknown manager identity'};$owned=Get-Process -Id $p.ProcessId;$owned.Kill();$owned.WaitForExit(15000)|Out-Null}",{VF_QA_PID:String(launch.pid),VF_QA_APP:app});
 }
 for(let attempt=0;attempt<100;attempt++){if(await ps("[bool](Get-Process -Id ([int]$env:VF_QA_PID) -ErrorAction SilentlyContinue)",{VF_QA_PID:String(launch.pid)})==='False')break;await delay(100);}
 session=null;await delay(300);
}
async function uninstall(refused=false){try{await execute(path.join(app,'unins000.exe'),['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/LOG='+path.join(evidence,refused?'uninstall-refused.log':'uninstall.log')],{timeout:180000,windowsHide:true,maxBuffer:1048576,env:{...process.env,NODE_OPTIONS:''}});assert.equal(refused,false,'Uninstall unexpectedly accepted a live process');}catch(error){if(!refused)throw error;assert.ok(Number.isInteger(error.code)&&error.code>0&&!error.killed);assert.match(await readFile(path.join(evidence,'uninstall-refused.log'),'utf8'),/application processes are still running|application binary is in use|own-account runtime has unresolved identity/i,'Uninstall must refuse because an application runtime is live');}}
async function updateCli(args,refused=false){try{await execute(path.join(app,'node.exe'),[path.join(app,'scripts/update-cli.mjs'),...args],{timeout:240000,windowsHide:true,maxBuffer:1048576,env:{...process.env,CI:'true',NODE_OPTIONS:''}});assert.equal(refused,false,'Update unexpectedly accepted invalid state');}catch(error){if(!refused)throw error;assert.ok(Number.isInteger(error.code)&&error.code>0&&!error.killed);}}

try{
 const candidateApp=path.join(evidence,'candidate-application');await mkdir(candidateApp);await execute('tar.exe',['-xzf',request.updateArchive,'-C',candidateApp],{timeout:300000});const candidateManifest=await verifyUpdateBundle(candidateApp,request.updateManifestSha256);
 await setup(request.baseline,'baseline-install');installed=true;const baselineRegistration=await registration();assert.notEqual(baselineRegistration.DisplayVersion,candidateManifest.version,'Native upgrade requires a genuinely older package');result.checks.cleanInstall=true;
 const programLink=path.join(await ps("[Environment]::GetFolderPath('Programs')"),'VirtuFold.lnk'),startupLink=path.join(await ps("[Environment]::GetFolderPath([Environment+SpecialFolder]::Startup,[Environment+SpecialFolderOption]::DoNotVerify)"),'VirtuFold.lnk'),oldShortcutHash=await fileDigest(programLink);await assert.rejects(access(startupLink));
 await launchManager();const iso=path.join(evidence,'fixture.iso'),bytes=Buffer.alloc(65536);bytes.write('CD001',32769);await writeFile(iso,bytes);
 const vm=await api('/api/persistent-vms',{name:'NativeLifecycle',iso,cpu:1,ram:512,size:1,network:'Offline',accelerator:'tcg',guestProfile:'linux-bios'});assert.match(vm.id,/^[a-f0-9-]{36}$/);result.checks.installedLaunch=true;
 const vmDir=path.join(home,'VMs','VirtuFold',vm.id),disk=path.join(vmDir,'disk.qcow2'),profile=path.join(vmDir,'machine.json');
 const originalDisk=await fileDigest(disk),baselineNode=await fileDigest(path.join(app,'node.exe'));await setup(request.candidate,'live-manager-refused',true);assert.equal(await fileDigest(disk),originalDisk);assert.equal(await fileDigest(path.join(app,'node.exe')),baselineNode);result.checks.liveManagerUpgradeRefused=true;
 await stopManager();const raw=path.join(evidence,'guest-sectors.raw'),converted=path.join(evidence,'guest-sectors.qcow2');await writeFile(raw,Buffer.alloc(8192,0xa5));await execute(path.join(app,'qemu/qemu-img.exe'),['convert','-f','raw','-O','qcow2',raw,converted]);await execute(path.join(app,'qemu/qemu-img.exe'),['resize',converted,'1G']);// User profiles and checkout evidence can be on different Windows volumes.
 await copyFile(disk,path.join(evidence,'initial-created-disk.qcow2'));await copyFile(converted,disk);assert.equal(await fileDigest(disk),await fileDigest(converted));
 let diskHash=await fileDigest(disk);const profileHash=await fileDigest(profile),note=path.join(app,'unknown-user-notes.txt');await writeFile(note,'User content must be retained, not deleted');await writeFile(path.join(app,'scripts/obsolete-qualification.mjs'),'obsolete prior payload fixture');
 await setup(request.candidate,'native-package-upgrade',false,'login');await verifyUpdateBundle(app,request.updateManifestSha256,{installed:true});const state=await installerState(app),prior=path.join(path.dirname(app),'.'+path.basename(app)+'.previous-'+state.id);assert.equal(await readFile(path.join(prior,'unknown-user-notes.txt'),'utf8'),'User content must be retained, not deleted');assert.equal(await fileDigest(disk),diskHash);assert.equal(await fileDigest(profile),profileHash);result.checks.packageUpgrade=true;result.packageUpgrade={from:baselineRegistration.DisplayVersion,to:candidateManifest.version,distinctVersion:true};result.checks.obsoleteFilesRetainedOutsideNewPayload=true;
 await launchManager();const first={...launch};await launchManager();assert.equal(launch.pid,first.pid);assert.equal(launch.url,first.url);result.checks.managerRelaunch=true;
 const inventory=await api('/api/host/inventory');assert.ok(inventory.machines.some(row=>row.id===vm.id&&!row.error));await stopManager();
 qemu=spawn(path.join(app,'qemu/qemu-system-x86_64.exe'),['-L',path.join(app,'qemu/share'),'-uuid',randomUUID(),'-accel','tcg','-m','128','-display','none','-S','-qmp','stdio'],{windowsHide:true,stdio:['pipe','pipe','pipe']});const exited=once(qemu,'close');let qemuError='';qemu.stderr.on('data',chunk=>qemuError+=chunk);const lines=createInterface({input:qemu.stdout})[Symbol.asyncIterator]();
 async function reply(){for(;;){const next=await lines.next();if(next.done)throw Error('Real QEMU exited: '+qemuError);const value=JSON.parse(next.value);if(!value.event)return value;}}
 assert.ok((await reply()).QMP);async function qmp(execute,argumentsValue){qemu.stdin.write(JSON.stringify({execute,...(argumentsValue?{arguments:argumentsValue}:{})})+'\n');const value=await reply();assert.ok('return' in value,JSON.stringify(value));return value.return;}
 await qmp('qmp_capabilities');await qmp('cont');await delay(750);assert.equal((await qmp('query-status')).running,true);result.checks.tcgFirmwareProcess=true;
 await setup(request.candidate,'live-qemu-upgrade-refused',true);await uninstall(true);assert.equal(qemu.exitCode,null);assert.equal((await qmp('query-status')).running,true);await verifyUpdateBundle(app,request.updateManifestSha256,{installed:true});result.checks.liveWorkerUpgradeAndUninstallRefused=true;await qmp('quit');assert.equal((await exited)[0],0);qemu=null;
 const sectorReference=path.join(evidence,'pre-backup-reference.qcow2');await copyFile(disk,sectorReference);
 await launchManager();const backup=path.join(evidence,'vm-backup');await api('/api/persistent-vms/'+vm.id+'/backup-create',{destination:backup});await api('/api/backups/verify',{bundle:backup});await api('/api/persistent-vms/'+vm.id+'/remove',{});await assert.rejects(access(vmDir));await api('/api/backups/restore',{bundle:backup});await execute(path.join(app,'qemu/qemu-img.exe'),['compare','-f','qcow2','-F','qcow2',sectorReference,disk]);diskHash=await fileDigest(disk);result.checks.realQemuDisk=true;result.checks.offlineBackupRestore=true;
 await updateCli(['apply','--candidate',candidateApp,'--manifest-sha256',request.updateManifestSha256],true);result.checks.runningManagerUpdateRefused=true;await stopManager();
 await updateCli(['apply','--candidate',candidateApp,'--manifest-sha256',request.updateManifestSha256]);result.checks.managedUpdate=true;await launchManager();assert.ok((await api('/api/host/inventory')).machines.some(row=>row.id===vm.id&&!row.error));await stopManager();
 const bad=path.join(evidence,'bad-health-candidate');await cp(candidateApp,bad,{recursive:true});await writeFile(path.join(bad,'scripts/serve.mjs'),"process.stderr.write('intentional native health refusal');process.exit(42);");const badManifest=await createUpdateManifest(bad,candidateManifest.version);await updateCli(['apply','--candidate',bad,'--manifest-sha256',badManifest.sha256],true);result.checks.failedHealthRollback=true;
 await updateCli(['rollback']);await launchManager();assert.ok((await api('/api/host/inventory')).machines.some(row=>row.id===vm.id&&!row.error));await stopManager();result.checks.manualRollback=true;
 await access(startupLink);await execute(powershell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(app,'scripts/windows-package-rollback.ps1')],{timeout:180000,windowsHide:true,maxBuffer:1048576,env:{...process.env,NODE_OPTIONS:''}});assert.equal((await registration()).DisplayVersion,baselineRegistration.DisplayVersion);assert.equal(await fileDigest(disk),diskHash);assert.equal(await readFile(note,'utf8'),'User content must be retained, not deleted');assert.equal(await fileDigest(programLink),oldShortcutHash);await assert.rejects(access(startupLink));await launchManager();assert.ok((await api('/api/host/inventory')).machines.some(row=>row.id===vm.id));await stopManager();result.checks.packageRollback=true;result.checks.rolledBackEntrypointLaunched=true;result.checks.exactEntrypointsRestored=true;
 await setup(request.candidate,'native-upgrade-after-rollback');await verifyUpdateBundle(app,request.updateManifestSha256,{installed:true});assert.equal(await fileDigest(disk),diskHash);assert.equal(await fileDigest(profile),profileHash);result.checks.dataRetained=true;
 await uninstall();installed=false;await assert.rejects(access(path.join(app,'node.exe')));assert.equal(await fileDigest(disk),diskHash);result.checks.uninstall=true;result.passed=true;
}catch(error){result.errors.push(String(error.stack??error).replace(/[a-f0-9]{64}/gi,'[redacted]'));process.exitCode=1;console.error(result.errors.at(-1));}
finally{
 if(qemu&&qemu.exitCode===null){qemu.kill();await once(qemu,'close');}
 if(installed){try{await stopManager();}catch(error){result.errors.push('Manager cleanup: '+error.message);}}
 await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({result:path.join(evidence,'result.json'),passed:result.passed,checks:result.checks,hostReboot:result.hostReboot.qualified,whpx:result.whpxQualified}));
}
