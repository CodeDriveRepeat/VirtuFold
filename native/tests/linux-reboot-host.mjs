// Starts/reboots only an owned disposable QEMU VM. No local reboot command.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {randomUUID,createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {access,mkdir,open,readFile,writeFile,rm,lstat,copyFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const run=promisify(execFile),options={},args=process.argv.slice(2);
for(let index=0;index<args.length;index+=2){assert.ok(['--package','--evidence','--source-sha'].includes(args[index])&&args[index+1]);options[args[index].slice(2)]=args[index+1];}
assert.equal(process.platform,'linux');assert.notEqual(process.getuid(),0);assert.equal(process.env.GITHUB_ACTIONS,'true','Use only a disposable GitHub Linux runner');assert.equal(process.env.RUNNER_OS,'Linux');assert.ok(path.isAbsolute(options.package)&&path.isAbsolute(options.evidence));assert.match(options['source-sha']??'',/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
const root=options.evidence;await mkdir(root,{mode:0o700}); // Never reuse another VM's evidence/key/disk.
const guestId=randomUUID(),sourceRevision=options['source-sha'],runnerBoot=(await readFile('/proc/sys/kernel/random/boot_id','utf8')).trim();
const imageBase='https://cloud-images.ubuntu.com/minimal/releases/noble/release-20261211/',imageName='ubuntu-24.04-minimal-cloudimg-amd64.img',imageSha='998917f30f02a11770923b651ee0b8526b54096b375981b4b3d1fbf232e59b60';
const result={schemaVersion:1,sourceRevision,platform:'linux',execution:{kind:'disposable-qemu-cloud-host',guestId,cpus:2,memoryMiB:4096,diskGiB:32},image:{url:imageBase+imageName,sha256:imageSha,checksumSource:imageBase+'SHA256SUMS'},candidate:{},runnerBootIdBefore:runnerBoot,runnerBootIdAfter:null,hostReboot:{qualified:false,scope:'Disposable Ubuntu VM kernel only'},passed:false,limitations:['Not physical-host power loss, physical desktop, product KVM, installed inner guest OS or active-guest crash recovery qualification.']};
const q=s=>"'"+s.replaceAll("'","'\\''")+"'",pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),budgetEnds=Date.now()+45*60000;
const call=(binary,args,extra={})=>{const timeout=Math.min(extra.timeout??120000,budgetEnds-Date.now());if(timeout<1)throw Error('Disposable VM qualification exceeded its 45 minute budget');return run(binary,args,{maxBuffer:2*1024*1024,...extra,timeout});};
async function digest(file){const handle=await open(file,'r');try{const hash=createHash('sha256');for await(const bytes of handle.createReadStream({autoClose:false}))hash.update(bytes);return hash.digest('hex');}finally{await handle.close();}}
const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
const key=path.join(root,'ssh-key'),known=path.join(root,'known-hosts'),remote='/home/ubuntu/virtufold-reboot';let vm,vmExit,serialHandle,sshReady=false;
function sshOptions(){return ['-i',key,'-p',String(port),'-o','BatchMode=yes','-o','ConnectTimeout=5','-o','ConnectionAttempts=1','-o','IdentitiesOnly=yes','-o','UserKnownHostsFile='+known,'-o','StrictHostKeyChecking='+(sshReady?'yes':'accept-new'),'ubuntu@127.0.0.1'];}
async function ssh(argv,extra={}){return call('/usr/bin/ssh',[...sshOptions(),argv.map(q).join(' ')],extra);}
async function copy(local,name){return call('/usr/bin/scp',['-q','-i',key,'-P',String(port),'-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','UserKnownHostsFile='+known,'-o','StrictHostKeyChecking=yes',local,'ubuntu@127.0.0.1:'+remote+'/'+name],{timeout:300000});}
function ensureVm(){if(vm.exitCode!==null||vm.signalCode!==null)throw Error('Disposable QEMU VM exited before qualification: '+vm.exitCode);}
async function waitSsh(changedFrom){
 const deadline=Math.min(Date.now()+600000,budgetEnds);let last='not ready';
 while(Date.now()<deadline){ensureVm();try{const boot=(await ssh(['/usr/bin/cat','/proc/sys/kernel/random/boot_id'],{timeout:10000})).stdout.trim();if(/^[a-f0-9-]{36}$/.test(boot)&&(!changedFrom||boot!==changedFrom)){sshReady=true;return boot;}last='kernel has not restarted yet';}catch(error){last=error.message.split('\n')[0];}await pause(3000);}
 throw Error('Disposable Ubuntu SSH/kernel readiness timed out: '+last);
}
try{
 const checksums=(await call('/usr/bin/curl',['-fsSL','--retry','2','--connect-timeout','15','--max-time','120',imageBase+'SHA256SUMS'])).stdout;const row=checksums.split('\n').map(line=>line.match(/^([a-f0-9]{64})\s+\*?(.+)$/)).find(match=>match?.[2]===imageName);assert.equal(row?.[1],imageSha,'Official dated image checksum changed');await writeFile(path.join(root,'SHA256SUMS'),checksums);
 const base=path.join(root,'ubuntu-base.img');console.log('Downloading pinned official Ubuntu image');await call('/usr/bin/curl',['-fsSL','--retry','2','--connect-timeout','15','--max-time','600',imageBase+imageName,'-o',base],{timeout:630000});assert.equal(await digest(base),imageSha);result.image.verified=true;result.candidate.sha256=await digest(options.package);
 await call('/usr/bin/ssh-keygen',['-q','-t','ed25519','-N','','-f',key]);const publicKey=(await readFile(key+'.pub','utf8')).trim();
 const userdata={users:[{name:'ubuntu',groups:['adm','sudo'],shell:'/bin/bash',lock_passwd:true,sudo:'ALL=(ALL) NOPASSWD:ALL',ssh_authorized_keys:[publicKey]}],disable_root:true,ssh_pwauth:false,write_files:[{path:'/etc/virtufold-disposable-reboot.json',owner:'root:root',permissions:'0644',content:JSON.stringify({guestId,sourceRevision})}]};
 await writeFile(path.join(root,'user-data'),'#cloud-config\n'+JSON.stringify(userdata)+'\n',{mode:0o600});await writeFile(path.join(root,'meta-data'),JSON.stringify({'instance-id':'virtufold-reboot-'+guestId,'local-hostname':'virtufold-reboot'})+'\n',{mode:0o600});const seed=path.join(root,'seed.img');await call('/usr/bin/cloud-localds',[seed,path.join(root,'user-data'),path.join(root,'meta-data')]);const disk=path.join(root,'host.qcow2');await call('/usr/bin/qemu-img',['create','-f','qcow2','-F','qcow2','-b',base,disk]);await call('/usr/bin/qemu-img',['resize',disk,'32G']);
 const kvm=await access('/dev/kvm',constants.R_OK|constants.W_OK).then(()=>true,()=>false),accelerator=kvm?'kvm':'tcg';result.execution.outerAccelerator=accelerator;
 serialHandle=await open(path.join(root,'qemu.stderr.log'),'wx',0o600);
 vm=spawn('/usr/bin/qemu-system-x86_64',['-name','VirtuFold-disposable-kernel-qualification','-uuid',guestId,'-machine','q35','-accel',accelerator==='tcg'?'tcg,thread=multi':'kvm','-cpu',kvm?'host':'max','-smp','2','-m','4096','-display','none','-serial','file:'+path.join(root,'serial.log'),'-monitor','none','-drive','file='+disk+',format=qcow2,if=virtio','-drive','file='+seed+',format=raw,if=virtio,readonly=on','-netdev','user,id=net,hostfwd=tcp:127.0.0.1:'+port+'-:22','-device','virtio-net-pci,netdev=net'],{stdio:['ignore','ignore',serialHandle.fd]});vmExit=once(vm,'close');vmExit.catch(()=>{});console.log('Booting disposable Ubuntu host with '+accelerator);await waitSsh();
 const guard="import os,json,stat,subprocess,sys; p='/etc/virtufold-disposable-reboot.json'; s=os.lstat(p); assert stat.S_ISREG(s.st_mode) and s.st_uid==0 and not s.st_mode&0o022; m=json.load(open(p)); assert m=={'guestId':sys.argv[1],'sourceRevision':sys.argv[2]}; actual=subprocess.check_output(['/usr/bin/sudo','-n','/usr/bin/cat','/sys/class/dmi/id/product_uuid'],text=True).strip().lower(); assert actual==sys.argv[1]";
 await ssh(['/usr/bin/python3','-c',guard,guestId,sourceRevision]);await ssh(['/usr/bin/cloud-init','status','--wait'],{timeout:600000});await ssh(['/usr/bin/mkdir','-m','700',remote]);
 await copy(options.package,'candidate.deb');assert.equal((await ssh(['/usr/bin/sha256sum',remote+'/candidate.deb'])).stdout.split(/\s+/)[0],result.candidate.sha256);
 console.log('Installing exact package inside the disposable host');await ssh(['/usr/bin/sudo','-n','/usr/bin/env','DEBIAN_FRONTEND=noninteractive','/usr/bin/apt-get','update'],{timeout:600000});await ssh(['/usr/bin/sudo','-n','/usr/bin/env','DEBIAN_FRONTEND=noninteractive','/usr/bin/apt-get','install','-y','--no-remove',remote+'/candidate.deb'],{timeout:1200000});
 const directory=path.dirname(fileURLToPath(import.meta.url));for(const name of ['linux-reboot-guest.mjs','host-reboot-qualification.mjs','host-identity.mjs'])await copy(path.join(directory,name),name);await copy(process.execPath,'control-node');await ssh(['/usr/bin/chmod','700',remote+'/control-node']);
 console.log('Preparing real installed workload and restart evidence');const prepared=await ssh([remote+'/control-node',remote+'/linux-reboot-guest.mjs','prepare',guestId,sourceRevision],{timeout:600000});await writeFile(path.join(root,'prepare.stdout.log'),prepared.stdout);const before=JSON.parse((await ssh(['/usr/bin/cat',remote+'/prepare.json'])).stdout);assert.equal(before.guestId,guestId);result.before=before;
 console.log('Requesting kernel reboot only inside validated disposable VM '+guestId);let requested;
 try{requested=await ssh([remote+'/control-node',remote+'/linux-reboot-guest.mjs','request-reboot',guestId,sourceRevision],{timeout:30000});}catch(error){if(error.code!==255)throw error;requested=error;}
 assert.ok(requested.stdout.includes('REBOOT_REQUEST_VALIDATED '+guestId),'The guarded VM reboot request was not validated');await waitSsh(before.bootId);
 console.log('Verifying changed kernel boot and retained installed workload');const verified=await ssh([remote+'/control-node',remote+'/linux-reboot-guest.mjs','verify',guestId,sourceRevision],{timeout:600000});await writeFile(path.join(root,'verify.stdout.log'),verified.stdout);const after=JSON.parse((await ssh(['/usr/bin/cat',remote+'/result.json'])).stdout);assert.equal(after.sourceRevision,sourceRevision);assert.equal(after.guestId,guestId);assert.equal(after.passed,true);assert.equal(after.vmId,before.vmId);assert.notEqual(after.kernelBootIdAfter,before.bootId);assert.equal(after.machineIdentityAfter,after.machineIdentityBefore);result.after=after;result.hostReboot={...after.hostReboot,qualified:true};result.passed=true;
 await writeFile(path.join(root,'guest-result.json'),JSON.stringify(after,null,2)+'\n');await writeFile(path.join(root,'host-helper-result.json'),(await ssh(['/usr/bin/cat',remote+'/restart-evidence/host-restart-result.json'])).stdout);
}catch(error){result.error=String(error.stack??error);process.exitCode=1;}
finally{
 if(vm&&vm.exitCode===null&&vm.signalCode===null){vm.kill('SIGTERM');let timer;try{await Promise.race([vmExit,new Promise(resolve=>{timer=setTimeout(()=>{vm.kill('SIGKILL');resolve();},10000);})]);}finally{clearTimeout(timer);}}
 await serialHandle?.close();await rm(key,{force:true});await rm(key+'.pub',{force:true});result.runnerBootIdAfter=(await readFile('/proc/sys/kernel/random/boot_id','utf8')).trim();if(result.runnerBootIdAfter!==runnerBoot){result.passed=false;result.error='Runner kernel changed: this test never authorizes a runner reboot';process.exitCode=1;}await writeFile(path.join(root,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
}
