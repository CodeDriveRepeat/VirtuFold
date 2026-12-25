// Runs only inside the explicitly marked disposable QEMU cloud host. Never
// invoke reboot from the runner: both marker ownership and DMI UUID must match.
import assert from 'node:assert/strict';
import {readFile,writeFile,lstat,mkdir,readdir,realpath} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {userInfo} from 'node:os';
import path from 'node:path';
import {hostRestartQualification} from './host-reboot-qualification.mjs';
import {hostIdentity} from './host-identity.mjs';
const [phase,guestId,sourceRevision]=process.argv.slice(2),root='/home/ubuntu/virtufold-reboot',app='/opt/virtufold',evidence=path.join(root,'restart-evidence'),run=promisify(execFile);
assert.ok(['prepare','verify','request-reboot'].includes(phase));assert.match(guestId??'',/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);assert.match(sourceRevision??'',/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);assert.equal(process.platform,'linux');assert.notEqual(process.getuid(),0);assert.equal(userInfo().username,'ubuntu');
const marker='/etc/virtufold-disposable-reboot.json',info=await lstat(marker);assert.ok(info.isFile()&&!info.isSymbolicLink()&&info.uid===0&&!(info.mode&0o022));const identity=JSON.parse(await readFile(marker,'utf8'));assert.equal(identity.guestId,guestId);assert.equal(identity.sourceRevision,sourceRevision);assert.equal((await run('/usr/bin/sudo',['-n','/usr/bin/cat','/sys/class/dmi/id/product_uuid'],{timeout:10000})).stdout.trim().toLowerCase(),guestId,'Reboot is allowed only inside the exact disposable QEMU VM');
const currentBoot=()=>readFile('/proc/sys/kernel/random/boot_id','utf8').then(text=>text.trim());
if(phase==='request-reboot'){
 const prepared=JSON.parse(await readFile(path.join(root,'prepare.json'),'utf8'));assert.equal(prepared.bootId,await currentBoot(),'The prepared kernel is no longer running');assert.equal(prepared.guestId,guestId);console.log('REBOOT_REQUEST_VALIDATED '+guestId);await run('/usr/bin/sudo',['-n','/usr/bin/systemctl','reboot'],{timeout:15000});
}else{
 const base='http://127.0.0.1:1468',env={...process.env,HOME:'/home/ubuntu',VIRTUFOLD_PORT:'1468',CI:'true',PYTHONDONTWRITEBYTECODE:'1'};let service,exited,token,vmId;
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const digest=async file=>{const handle=await import('node:fs/promises').then(fs=>fs.open(file,'r'));try{const hash=createHash('sha256');for await(const bytes of handle.createReadStream({autoClose:false}))hash.update(bytes);return hash.digest('hex');}finally{await handle.close();}};
 async function api(route,body){const response=await fetch(base+route,{...(body?{method:'POST',body:JSON.stringify(body)}:{}),headers:{Origin:base,'Content-Type':'application/json','X-VirtuFold-Token':token??''},signal:AbortSignal.timeout(180000)});const value=await response.json();assert.ok(response.ok,value.error);return value;}
 async function start(){
  service=spawn('/usr/bin/virtufold',['--backend=direct','--no-open'],{env,stdio:['ignore','pipe','pipe']});exited=once(service,'close');let stderr='';service.stderr.on('data',bytes=>{stderr=(stderr+bytes).slice(-4096);});let timer;
  try{await Promise.race([once(service.stdout,'data'),exited.then(([code])=>{throw Error('Installed manager failed '+code+': '+stderr);}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Installed manager startup timed out')),180000);})]);}finally{clearTimeout(timer);}service.stdout.resume();({token}=await api('/api/session'));
 }
 async function stop(){if(service){service.kill('SIGTERM');await exited;service=null;}}
 async function stopBlank(){
  const matches=[];for(const pid of await readdir('/proc')){if(!/^\d+$/.test(pid))continue;try{const args=(await readFile('/proc/'+pid+'/cmdline')).toString().split('\0');if(args.includes('-uuid')&&args[args.indexOf('-uuid')+1]===vmId)matches.push(pid);}catch{}}
  assert.equal(matches.length,1);const pid=matches[0];assert.equal(await realpath('/proc/'+pid+'/exe'),await realpath('/usr/bin/qemu-system-x86_64'));const before=await readFile('/proc/'+pid+'/stat','utf8'),fields=before.slice(before.lastIndexOf(')')+2).split(' ');assert.ok((await readFile('/proc/'+fields[1]+'/cmdline')).toString().includes('/opt/virtufold/scripts/supervisor.mjs'));const now=await readFile('/proc/'+pid+'/stat','utf8');assert.equal(now.slice(now.lastIndexOf(')')+2).split(' ')[19],fields[19]);process.kill(Number(pid),'SIGTERM');
  for(let attempt=0;attempt<300;attempt++){try{await lstat('/home/ubuntu/VMs/VirtuFold/'+vmId+'/running.lock');await pause(100);}catch(error){if(error.code==='ENOENT')return;throw error;}}throw Error('Owned BIOS fixture did not stop');
 }
 try{
  if(phase==='prepare'){
   await assert.rejects(lstat(path.join(root,'prepare.json')),{code:'ENOENT'});await start();const iso=path.join(root,'blank.iso'),bytes=Buffer.alloc(65536);bytes.write('CD001',32769);await writeFile(iso,bytes);
   ({id:vmId}=await api('/api/persistent-vms',{name:'KernelRestartFixture',guestProfile:'linux-bios',iso,cpu:1,ram:512,size:1,network:'Offline',accelerator:'tcg'}));await api('/api/persistent-vms/'+vmId+'/start',{});assert.equal((await api('/api/persistent-vms')).find(vm=>vm.id===vmId).state,'running');await stopBlank();await stop();
   const dir='/home/ubuntu/VMs/VirtuFold/'+vmId,files=['machine.json','disk.qcow2','installer.iso'].map(name=>path.join(dir,name));
   const before={schemaVersion:1,sourceRevision,guestId,vmId,bootId:await currentBoot(),os:await hostIdentity(),data:await Promise.all(files.map(async file=>({path:file,sha256:await digest(file)}))),fixtureStateAtRestart:'shut off',guestOsBooted:false};
   await hostRestartQualification({phase:'prepare',evidence,app,files,sourceRevision});await writeFile(path.join(root,'prepare.json'),JSON.stringify(before,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify(before));
  }else{
   const before=JSON.parse(await readFile(path.join(root,'prepare.json'),'utf8'));assert.equal(before.sourceRevision,sourceRevision);assert.equal(before.guestId,guestId);vmId=before.vmId;
   const restarted=await hostRestartQualification({phase:'verify',evidence,app});await start();const found=(await api('/api/persistent-vms')).find(vm=>vm.id===vmId);assert.ok(found,'Original VM identity missing after actual kernel restart');assert.equal(found.state,'shut off');assert.equal(found.name,'KernelRestartFixture');await api('/api/persistent-vms/'+vmId+'/start',{});assert.equal((await api('/api/persistent-vms')).find(vm=>vm.id===vmId).state,'running');await stopBlank();await stop();
   for(const file of before.data)assert.equal(await digest(file.path),file.sha256,'Fixture data changed across restart/relaunch: '+file.path);
   const result={schemaVersion:1,sourceRevision,guestId,platform:'linux',os:await hostIdentity(),vmId,machineIdentityBefore:restarted.beforeIdentity.machine,machineIdentityAfter:restarted.afterIdentity.machine,kernelBootIdBefore:before.bootId,kernelBootIdAfter:await currentBoot(),uidBefore:restarted.beforeIdentity.uid,uidAfter:restarted.afterIdentity.uid,hostReboot:{qualified:true,scope:'Actual Ubuntu kernel restart inside a disposable QEMU cloud-host VM; not the runner or a physical desktop'},lockRecoveryQualified:restarted.lockRecoveryQualified,installedRelaunchQualified:true,preservedBiosFixtureRestartQualified:true,guestOsBooted:false,fixtureStateAtRestart:'shut off',data:before.data,passed:true,limitations:['Software-emulated BIOS fixture only; no installed guest OS, physical desktop, abrupt running-guest recovery or product KVM qualification.']};
   assert.notEqual(result.kernelBootIdBefore,result.kernelBootIdAfter);await writeFile(path.join(root,'result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify(result));
  }
 }finally{await stop();}
}
