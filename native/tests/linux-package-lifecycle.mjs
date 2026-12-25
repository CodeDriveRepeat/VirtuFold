// Hosted disposable-runner qualification, never a workstation reboot test.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {readFile,writeFile,mkdir,readdir,lstat,realpath,cp,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createServer} from 'node:net';
import path from 'node:path';
import {hostIdentity} from './host-identity.mjs';
import {createUpdateManifest,fileDigest} from '../../apps/desktop/scripts/update-manifest.mjs';
const execute=promisify(execFile),args=process.argv.slice(2),options={};
for(let index=0;index<args.length;index+=2){assert.ok(['--baseline','--candidate','--evidence','--source-sha','--baseline-kind','--expected-baseline-sha256'].includes(args[index])&&args[index+1]);options[args[index].slice(2)]=args[index+1];}
const baselineKind=options['baseline-kind']||'same-source';assert.ok(['same-source','released'].includes(baselineKind));
assert.equal(process.platform,'linux');assert.notEqual(process.getuid(),0);assert.equal(process.env.GITHUB_ACTIONS,'true','This script only mutates a disposable GitHub-hosted Linux runner.');assert.equal(process.env.RUNNER_OS,'Linux');assert.match(options['source-sha'],/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
for(const key of ['baseline','candidate','evidence'])assert.ok(path.isAbsolute(options[key]),'Use absolute artifact paths');
const evidence=options.evidence,home=path.join(evidence,'home');await mkdir(home,{recursive:true,mode:0o700});
const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
const env={...process.env,HOME:home,XDG_STATE_HOME:path.join(home,'.local/state'),VIRTUFOLD_PORT:String(port),PYTHONDONTWRITEBYTECODE:'1'},base='http://127.0.0.1:'+port;
const checks={},result={schemaVersion:1,sourceRevision:options['source-sha'],platform:'linux',os:await hostIdentity(),execution:{kind:'hosted-runner'},artifacts:{},checks,hostReboot:{qualified:false,bootIdBefore:(await readFile('/proc/sys/kernel/random/boot_id','utf8')).trim(),bootIdAfter:null,managerAndGuestStateRecovered:false},passed:false,limitations:['Hosted-runner native package and managed-update mechanics; no physical host, kernel reboot, KVM performance or installed guest OS qualification.',baselineKind==='same-source'?'The older Debian package is a same-source lower-version fixture, not a prior released baseline compatibility test.':'Released beta.3 and the candidate currently share the same dpkg version: this tests older-source data compatibility with actual same-version package replacement, not version ordering.']};
let service,serviceExit,token,vmId;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function run(binary,args,extra={}){return execute(binary,args,{env,timeout:900000,maxBuffer:4*1024*1024,...extra});}
async function packageVersion(){return (await run('/usr/bin/dpkg-query',['-W','-f=${Version}','virtufold'])).stdout;}
async function apt(action,file,downgrade=false){return run('/usr/bin/sudo',['-n','/usr/bin/env','DEBIAN_FRONTEND=noninteractive','/usr/bin/apt-get',action,'-y','--no-remove',...(baselineKind==='released'?['--reinstall']:[]),...(downgrade?['--allow-downgrades']:[]),file]);}
async function requireActiveProcessRefusal(){
 let failure;try{await apt('install',options.candidate);}catch(error){failure=error;}
 assert.ok(failure,'Package replacement unexpectedly accepted an active manager/guest');
 assert.equal(failure.code,100,'Expected apt/dpkg refusal, not a launcher, timeout or infrastructure error');
 const diagnostic=(failure.stdout??'')+'\n'+(failure.stderr??'');
 const active=diagnostic.match(/Quit every VirtuFold manager and shut down QEMU\/TPM guests on all local accounts before changing the package \(active PIDs: ([\d, ]+)\)\. Guest files have not been changed\./);
 assert.ok(active,'Missing the embedded Python package-maintenance active-process refusal: '+diagnostic.slice(-4096));
 return {passed:true,reason:'package-maintenance-active-processes',activePids:active[1].split(', ').map(Number)};
}
async function start(){
 assert.ok(!service);service=spawn('/usr/bin/virtufold',['--backend=direct','--no-open'],{env,stdio:['ignore','pipe','pipe']});serviceExit=once(service,'close');let errors='';service.stderr.on('data',bytes=>{errors=(errors+bytes).slice(-4096);});
 let timer;try{await Promise.race([once(service.stdout,'data'),serviceExit.then(([code])=>{throw Error('Installed launcher exited '+code+': '+errors);}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Installed launcher did not become ready')),60000);})]);}finally{clearTimeout(timer);}
 service.stdout.resume();({token}=await api('/api/session'));assert.match(token,/^[a-f0-9]{64}$/);
}
async function stop(){if(!service)return;service.kill('SIGTERM');await serviceExit;service=null;}
async function api(route,body){const response=await fetch(base+route,{...(body?{method:'POST',body:JSON.stringify(body)}:{}),headers:{Origin:base,'Content-Type':'application/json','X-VirtuFold-Token':token??''},signal:AbortSignal.timeout(120000)});const value=await response.json();assert.ok(response.ok,value.error);return value;}
async function userDataDigest(){
 const hash=createHash('sha256');
 async function visit(directory,prefix){let entries;try{entries=await readdir(directory,{withFileTypes:true});}catch(error){if(error.code==='ENOENT')return;throw error;}for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name))){const file=path.join(directory,entry.name),name=prefix+'/'+entry.name;if(entry.isDirectory())await visit(file,name);else{const info=await lstat(file);assert.ok(info.isFile()&&!info.isSymbolicLink());hash.update(name+'\0'+await fileDigest(file)+'\n');}}}
 for(const name of ['VMs','VirtuFold','.local/state/virtufold'])await visit(path.join(home,name),name);return hash.digest('hex');
}
async function stopOwnedBlankGuest(){
 const matches=[];for(const pid of await readdir('/proc')){if(!/^\d+$/.test(pid))continue;try{const args=(await readFile('/proc/'+pid+'/cmdline')).toString().split('\0');if(args.includes('-uuid')&&args[args.indexOf('-uuid')+1]===vmId)matches.push(pid);}catch{}}
 assert.equal(matches.length,1);const pid=matches[0],exe=await realpath('/usr/bin/qemu-system-x86_64');assert.equal(await realpath('/proc/'+pid+'/exe'),exe);const stat=await readFile('/proc/'+pid+'/stat','utf8'),fields=stat.slice(stat.lastIndexOf(')')+2).split(' '),parent=(await readFile('/proc/'+fields[1]+'/cmdline')).toString();assert.ok(parent.includes('/opt/virtufold/scripts/supervisor.mjs'));const current=await readFile('/proc/'+pid+'/stat','utf8');assert.equal(current.slice(current.lastIndexOf(')')+2).split(' ')[19],fields[19]);process.kill(Number(pid),'SIGTERM');
 for(let attempt=0;attempt<100;attempt++){try{await lstat(path.join(home,'VMs/VirtuFold',vmId,'running.lock'));await pause(100);}catch(error){if(error.code==='ENOENT')return;throw error;}}throw Error('Owned blank guest did not release its lock');
}
async function update(command,candidate,hash){return run('/opt/virtufold/node',['/opt/virtufold/scripts/update-cli.mjs',command,'--base','/opt/virtufold','--backend','direct',...(candidate?['--candidate',candidate,'--manifest-sha256',hash]:[])]);}
try{
 await assert.rejects(lstat('/opt/virtufold'),{code:'ENOENT'});
 for(const key of ['baseline','candidate']){const version=(await run('/usr/bin/dpkg-deb',['-f',options[key],'Version'])).stdout.trim();result.artifacts[key+'Deb']={sha256:await fileDigest(options[key]),version};}
 if(options['expected-baseline-sha256'])assert.equal(result.artifacts.baselineDeb.sha256,options['expected-baseline-sha256']);
 if(baselineKind==='released'){assert.equal(result.artifacts.baselineDeb.sha256,'da70b37dfa0814c9035b7372f607d57b052a4058e50713dc4a43ed6a1e586ef2');result.artifacts.baselineDeb.releaseTag='v0.3.8-beta.3+installers.1';}
 else await run('/usr/bin/dpkg',['--compare-versions',result.artifacts.baselineDeb.version,'lt',result.artifacts.candidateDeb.version]);
 await apt('install',options.baseline);assert.equal(await packageVersion(),result.artifacts.baselineDeb.version);const baselineServe=await fileDigest('/opt/virtufold/scripts/serve.mjs');result.artifacts.baselineDeb.installedServeSha256=baselineServe;await start();
 const iso=path.join(evidence,'blank-installer.iso'),bytes=Buffer.alloc(65536);bytes.write('CD001',32769);await writeFile(iso,bytes);
 ({id:vmId}=await api('/api/persistent-vms',{name:'LifecycleGuest',guestProfile:'linux-bios',iso,cpu:1,ram:512,size:1,network:'Offline',accelerator:'tcg'}));
 await api('/api/host/vnet',{name:'LifecycleLab',cidr:'10.88.0.0/16'});await api('/api/host/disk',{size:1});await mkdir(path.join(home,'VirtuFold'),{recursive:true});await writeFile(path.join(home,'VirtuFold','user-workspace.txt'),'preserve the user workspace');
 checks.runningManagerUpgradeRefused=await requireActiveProcessRefusal();assert.equal(await packageVersion(),result.artifacts.baselineDeb.version);assert.equal(await fileDigest('/opt/virtufold/scripts/serve.mjs'),baselineServe);
 await api('/api/persistent-vms/'+vmId+'/start',{});assert.equal((await api('/api/persistent-vms')).find(vm=>vm.id===vmId).state,'running');
 await stop();checks.detachedQemuUpgradeRefused=await requireActiveProcessRefusal();assert.equal(await packageVersion(),result.artifacts.baselineDeb.version);assert.equal(await fileDigest('/opt/virtufold/scripts/serve.mjs'),baselineServe);
 await stopOwnedBlankGuest();checks.nativeGuest={passed:true,guestOsBooted:false,stopMethod:'SIGTERM of exact-owned blank BIOS fixture, not a guest OS shutdown test'};
 const before=await userDataDigest();await apt('install',options.candidate);assert.equal(await packageVersion(),result.artifacts.candidateDeb.version);const candidateServe=await fileDigest('/opt/virtufold/scripts/serve.mjs');result.artifacts.candidateDeb.installedServeSha256=candidateServe;if(baselineKind==='released')assert.notEqual(candidateServe,baselineServe,'Released baseline code must actually be replaced');assert.equal(await userDataDigest(),before);await start();assert.ok((await api('/api/persistent-vms')).some(vm=>vm.id===vmId));await stop();checks.packageUpgrade={passed:true,baselineKind:baselineKind==='released'?'pinned-released-artifact':'same-source-lower-dpkg-version-fixture',method:baselineKind==='released'?'native dpkg same-version replacement of older-source released bytes':'native dpkg lower-to-higher-version upgrade',dataBeforeSha256:before,dataAfterSha256:await userDataDigest()};
 if(baselineKind==='same-source'){
 const pauseRoot='/run/virtufold-lifecycle-pause';await assert.rejects(lstat(pauseRoot),{code:'ENOENT'});await run('/usr/bin/sudo',['-n','/usr/bin/install','-d','-m','755',pauseRoot]);const downgrade=apt('install',options.baseline,true);downgrade.catch(()=>{});
 try{let entered=false;for(let attempt=0;attempt<600;attempt++){try{await lstat(path.join(pauseRoot,'entered'));entered=true;break;}catch(error){if(error.code!=='ENOENT')throw error;}await pause(100);}assert.equal(entered,true,'Instrumented lower-version fixture did not enter its real dpkg gate');await assert.rejects(run('/usr/bin/virtufold',['--backend=direct','--no-open'],{timeout:15000}),/maintenance|package/i);checks.launchDuringPackageChangeRefused={passed:true};}
 finally{await run('/usr/bin/sudo',['-n','/usr/bin/touch',path.join(pauseRoot,'release')]);try{await downgrade;}finally{await run('/usr/bin/sudo',['-n','/usr/bin/rm','-rf',pauseRoot]);}}
 assert.equal(await packageVersion(),result.artifacts.baselineDeb.version);assert.equal(await fileDigest('/opt/virtufold/scripts/serve.mjs'),baselineServe);await start();assert.ok((await api('/api/persistent-vms')).some(vm=>vm.id===vmId));await stop();assert.equal(await userDataDigest(),before);checks.packageRollback={passed:true,method:'native dpkg downgrade to retained lower-version guarded package',dataBeforeSha256:before,dataAfterSha256:await userDataDigest()};await apt('install',options.candidate);assert.equal(await fileDigest('/opt/virtufold/scripts/serve.mjs'),candidateServe);
 }else result.limitations.push('Rollback to the unguarded published legacy package is not attempted or qualified: its configure script cannot finalize the new maintenance gate. Administrator recovery would be required.');
 const candidate=path.join(evidence,'managed-candidate');await cp('/opt/virtufold',candidate,{recursive:true});await writeFile(path.join(candidate,'dist/lifecycle-probe.txt'),'managed qualification fixture');const version=JSON.parse(await readFile(path.join(candidate,'application-update.json'),'utf8')).version;const {sha256}=await createUpdateManifest(candidate,version);result.artifacts.updateBundle={manifestSha256:sha256,kind:'same-source-complete-payload-with-distinct-static-probe'};
 await update('apply',candidate,sha256);await start();assert.equal(await (await fetch(base+'/lifecycle-probe.txt')).text(),'managed qualification fixture');await stop();await update('rollback');await start();assert.notEqual((await fetch(base+'/lifecycle-probe.txt')).status,200);assert.equal((await api('/api/persistent-vms')).some(vm=>vm.id===vmId),true);await stop();assert.equal(await userDataDigest(),before);checks.installedLaunch={passed:true};checks.managedUpdateRollback={passed:true,dataBeforeSha256:before,dataAfterSha256:await userDataDigest()};
 const failed=path.join(evidence,'failed-candidate');await cp(candidate,failed,{recursive:true});const serve=path.join(failed,'scripts/serve.mjs');await writeFile(serve,"throw Error('Intentional disposable qualification startup failure');\n"+await readFile(serve,'utf8'));const bad=await createUpdateManifest(failed,version);await assert.rejects(update('apply',failed,bad.sha256));const status=JSON.parse((await update('status')).stdout);assert.equal(status.active,null);assert.equal(status.pending,false);assert.equal(await userDataDigest(),before);checks.failedHealthRollback={passed:true};
 await run('/usr/bin/sudo',['-n','/usr/bin/apt-get','remove','-y','virtufold']);assert.equal(await userDataDigest(),before);checks.packageRemoval={passed:true,dataRetained:true};await apt('install',options.candidate);await start();assert.ok((await api('/api/persistent-vms')).some(vm=>vm.id===vmId));await stop();assert.equal(await userDataDigest(),before);checks.reinstall={passed:true,dataRetained:true};result.passed=true;
}catch(error){result.error=String(error.stack??error);process.exitCode=1;}
finally{
 try{await stop();}catch(error){result.cleanupError=error.message;process.exitCode=1;}
 if(vmId)try{await lstat(path.join(home,'VMs/VirtuFold',vmId,'running.lock'));await stopOwnedBlankGuest();}catch(error){if(error.code!=='ENOENT'){result.guestCleanupError=error.message;process.exitCode=1;}}
 if(process.exitCode)result.passed=false;
 result.hostReboot.bootIdAfter=(await readFile('/proc/sys/kernel/random/boot_id','utf8')).trim();await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
}
