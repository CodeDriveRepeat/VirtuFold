// Opt-in viewing check after successful Windows installation acceptance.
// Reuses the stopped test disk, TPM and variables without regeneration.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {readFile,writeFile,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
import {monitor} from '../../apps/desktop/scripts/qmp.mjs';
import {tpmArgs} from '../../apps/desktop/scripts/tpm.mjs';
import {verifyRdpAuthentication} from './rdp-authentication.mjs';
import {openConsole,openExistingConsole} from '../../apps/desktop/scripts/console.mjs';
import {runtimeEnvironment} from '../../apps/desktop/scripts/runtime-env.mjs';
import {verifyRuntime} from '../../apps/desktop/scripts/runtime-manifest.mjs';
assert.equal(process.platform,'win32');
const root=fileURLToPath(new URL('../../',import.meta.url)),evidence=path.resolve(process.argv[2]??'');
const offline=process.argv[3]==='--offline-console';assert.ok(!process.argv[3]||offline);
assert.equal(path.dirname(evidence),path.join(root,'apps/desktop/test-evidence'));assert.match(path.basename(evidence),/^windows11-[a-f0-9-]{36}$/);
assert.equal((await lstat(evidence)).isSymbolicLink(),false);
for(const name of ['identity.json','host-observation.json','disk.qcow2','vars.json','NVChip','tpm.json',...(offline?[]:['result.json'])])assert.equal((await lstat(path.join(evidence,name))).isFile(),true,'Expected an owned regular acceptance file');
const identity=JSON.parse(await readFile(path.join(evidence,'identity.json'),'utf8'));
assert.match(identity.id,/^[a-f0-9-]{36}$/);
const result=offline?null:JSON.parse(await readFile(path.join(evidence,'result.json'),'utf8'));
const observed=JSON.parse((await readFile(path.join(evidence,'host-observation.json'),'utf8')).replace(/^\uFEFF/,''));
assert.equal(observed.id,identity.id);
if(!offline){assert.equal(result.id,identity.id);assert.equal(result.windows11Installation,true);assert.equal(result.installedOsBootWithoutIso,true);assert.equal(result.cold.secureBoot,true);assert.equal(result.cold.tpmReady,true);assert.equal(result.cold.rdpNlaRequired,true);}
assert.equal(observed.accelerator,'whpx');assert.ok(['sata','nvme'].includes(observed.controller));
const sources={'qemu-system-x86_64.exe':'.native-build/qemu-11.2-build/qemu-system-x86_64.exe','virtufold-tpm.dll':'.native-build/tpm-build/Release/virtufold-tpm.dll','share/virtufold-secure-code.fd':'.native-build/edk2-pv/Build/OvmfX64/RELEASE_VS2022/FV/OVMF.fd','share/virtufold-secure-vars.json':'.native-build/firmware/secure-vars-pv.json'};
assert.ok(path.isAbsolute(observed.romDirectory));
for(const name of ['efi-e1000e.rom','vgabios-stdvga.bin','kvmvapic.bin'])assert.equal(createHash('sha256').update(await readFile(path.join(observed.romDirectory,name))).digest('hex'),observed.files['share/'+name],'The accepted ROM changed');
for(const [name,file] of Object.entries(sources))assert.equal(createHash('sha256').update(await readFile(path.join(root,file))).digest('hex'),observed.files[name],'The accepted runtime changed');
const binary=path.join(root,sources['qemu-system-x86_64.exe']),runtime=path.join(root,'.native-build/tpm-build/Release');
const check=`$ErrorActionPreference='Stop'; @(Get-CimInstance Win32_Process -Filter "Name='qemu-system-x86_64.exe'" | Where-Object { $_.CommandLine -match '(?:^|\\s)-uuid\\s+"?${identity.id}(?:"|\\s|$)' }).Count`;
const {stdout:existing}=await promisify(execFile)(path.win32.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(check,'utf16le').toString('base64')],{windowsHide:true,timeout:15000});
assert.equal(existing.trim(),'0','The accepted guest is already running; stop its owned supervisor before this check');
const env={...process.env,PATH:path.join(root,'.native-build/msys64/ucrt64/bin')+path.delimiter+process.env.PATH};
if(offline){
 const graphical=await verifyRuntime(path.resolve(process.env.VIRTUFOLD_TEST_GRAPHICAL_RUNTIME??''));
 assert.equal(graphical.manifest.files['qemu-system-x86_64.exe'].sha256,observed.files['qemu-system-x86_64.exe']);
 Object.assign(env,await runtimeEnvironment(path.join(graphical.root,'qemu-system-x86_64.exe'),{cache:path.join(evidence,'graphical-runtime-cache')}));
 env.PATH=path.join(root,'.native-build/msys64/ucrt64/bin')+path.delimiter+process.env.PATH;
}
process.env.PATH=env.PATH;
const setupMedia=path.join(evidence,'setup-media').replaceAll('\\','/').replaceAll(',',',,');
const args=['-L',observed.romDirectory,'-machine','q35','-accel','whpx','-cpu','host','-m','8192','-smp','4','-uuid',identity.id,'-display','none','-device','VGA','-bios',path.join(root,sources['share/virtufold-secure-code.fd']),'-device','uefi-vars-x64,jsonfile=vars.json,force-secure-boot=on,use-pio=on',...await tpmArgs(evidence,identity.id,{tpm:'tpm-crb'},runtime,binary),'-drive','file=disk.qcow2,if=none,id=os,format=qcow2','-device','ich9-ahci,id=storage','-device',observed.controller==='nvme'?'nvme,drive=os,serial=VirtuFoldAcceptance':'ide-hd,drive=os,bus=storage.0','-netdev',`user,id=network,hostfwd=tcp:127.0.0.1:${identity.rdpPort}-:3389`,'-device','e1000e,netdev=network','-serial','file:rdp-serial.log','-qmp','stdio'];
// Keep the accepted cold-boot PCI/USB layout; only the installation ISO is absent.
const networkIndex=args.indexOf('-netdev');
args.splice(networkIndex,0,'-drive',`file=fat:16:${setupMedia},format=raw,readonly=on,if=none,id=setup`,'-device','qemu-xhci,id=usb','-device','usb-storage,drive=setup,bus=usb.0,removable=on');
const diskDevice=args.indexOf(observed.controller==='nvme'?'nvme,drive=os,serial=VirtuFoldAcceptance':'ide-hd,drive=os,bus=storage.0');args[diskDevice]+=',bootindex=2';
if(offline){
 args[args.indexOf('-display')+1]='gtk,window-close=off';
 args.splice(args.indexOf('-netdev'),2,'-nic','none');
 args[args.indexOf('e1000e,netdev=network')]='e1000e';
 args[args.indexOf('-serial')+1]='file:offline-console-serial.log';
}
const guest=spawn(binary,args,{cwd:evidence,env,windowsHide:true}),closed=once(guest,'close'),qmp=monitor(guest,180000);
guest.stderr.resume();const timer=setTimeout(()=>guest.kill(),15*60*1000);let viewer;
try{
 await qmp.ready(identity.id);
 if(offline){
  await openConsole(guest.pid);await openExistingConsole(identity.id);
  console.log(JSON.stringify({evidence,id:identity.id,stage:'Offline console opened; observe the bounded login-screen check'}));
  for(let attempt=0;attempt<10;attempt++){await delay(30000);await qmp.execute('screendump',{filename:path.join(evidence,'offline-login.png'),format:'png'});}
  await writeFile(path.join(evidence,'offline-console.json'),JSON.stringify({consoleOpened:true,networkDisconnected:true,loginVisuallyVerified:false,scope:'Native console activation only; inspect offline-login.png separately'},null,2));
 }else{
 let authentication;
 for(let attempt=0;attempt<4;attempt++){
  try{authentication=await verifyRdpAuthentication({evidence,id:identity.id,port:identity.rdpPort,report:result.cold,qmp});break;}
  catch(error){if(attempt===3)throw error;await delay(5000);}
 }
 const credentials=JSON.parse(await readFile(path.join(evidence,'credentials.private.json'),'utf8'));
 const client=path.join(root,'.native-build/rdp-client/ucrt64/bin/sdl-freerdp.exe');
 const title='VirtuFold RDP acceptance '+identity.id.slice(0,8);
 viewer=spawn(client,[`/v:127.0.0.1:${identity.rdpPort}`,`/u:${credentials.user}`,'/d:.','/from-stdin',`/cert:fingerprint:sha256:${result.cold.rdpCertificateSha256}`,'-clipboard','/size:1024x768','/t:'+title,'/log-level:ERROR'],{env:{...env,PATH:path.dirname(client)+path.delimiter+env.PATH},windowsHide:false,stdio:['pipe','ignore','ignore']});
 const viewerClosed=new Promise(resolve=>viewer.once('close',(code,signal)=>resolve({code,signal})));viewer.stdin.on('error',()=>{});viewer.stdin.end(credentials.password+'\n');
 await once(viewer,'spawn');
 console.log(JSON.stringify({evidence,id:identity.id,stage:'Pinned NLA passed; inspect the RDP window before its bounded close',title}));
 await Promise.race([delay(180000),viewerClosed.then(()=>{throw Error('RDP viewer exited before visual observation');})]);
 viewer.kill();await viewerClosed;
 await writeFile(path.join(evidence,'rdp-authentication.json'),JSON.stringify({...authentication,viewerLaunched:true,visualInteractionVerified:false,scope:'Pinned NLA passed; visual observation is a separate manual evidence record'},null,2));
 }
 await qmp.control('shutdown');await closed;
 console.log(JSON.stringify({evidence,...(offline?{offlineConsoleOpened:true}:{nlaAuthentication:true}),visualInteractionVerified:false}));
}finally{clearTimeout(timer);if(viewer&&viewer.exitCode===null&&viewer.signalCode===null)viewer.kill();if(guest.exitCode===null&&guest.signalCode===null)guest.kill();await closed.catch(()=>{});}
