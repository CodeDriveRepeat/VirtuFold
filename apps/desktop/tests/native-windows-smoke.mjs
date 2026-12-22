// Explicit smoke check: disposable evidence only, never existing user VMs.
import assert from 'node:assert/strict';
import {spawn,execFileSync,execFile} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {mkdir,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {promisify} from 'node:util';
import {pathToFileURL,fileURLToPath} from 'node:url';
const application=process.env.VIRTUFOLD_SMOKE_APPLICATION_DIR?path.resolve(process.env.VIRTUFOLD_SMOKE_APPLICATION_DIR):fileURLToPath(new URL('../',import.meta.url));
const load=name=>import(pathToFileURL(path.join(application,'scripts',name)).href);
const [{firmwareDependencies,provisionFirmware,firmwareArgs,protectedFirmwareDependencies,provisionProtectedFirmware},{hardwareArgs,checkHardware},{openConsole,openExistingConsole},{runtimeEnvironment}]=await Promise.all(['firmware.mjs','hardware.mjs','console.mjs','runtime-env.mjs'].map(load));
if(process.platform!=='win32')throw Error('Run this smoke check on Windows.');
const runtime=path.resolve(process.argv[2]||'C:/Program Files/qemu');
const accelerator=process.argv[3]||'tcg';
assert.ok(['tcg','whpx'].includes(accelerator),'Choose the accelerator explicitly');
const iso=process.argv[4]?path.resolve(process.argv[4]):undefined;
const root=path.resolve('test-evidence','native-'+randomUUID());await mkdir(root,{recursive:true});
const binary=path.join(runtime,'qemu-system-x86_64.exe');
const environment=await runtimeEnvironment(binary,{cache:path.join(root,'runtime-cache')});
const cpuModel=process.env.VIRTUFOLD_SMOKE_CPU;assert.ok(!cpuModel||['host','max'].includes(cpuModel));
const bootMilliseconds=Math.min(180000,Math.max(0,Number(process.env.VIRTUFOLD_SMOKE_BOOT_MS)||(iso?10000:2500)));
const result={application,qemu:execFileSync(binary,['--version'],{encoding:'utf8'}).split('\n')[0],accelerator,iso,checks:[]};
for(const profile of (process.env.VIRTUFOLD_SMOKE_PROFILE?[process.env.VIRTUFOLD_SMOKE_PROFILE]:['linux-bios','windows10-uefi'])){
 const cwd=path.join(root,profile);await mkdir(cwd);
 const id=randomUUID();
 const hw={version:1,controller:profile==='linux-bios'?'virtio':'sata',display:'VGA',bootOrder:'dc',nics:[{model:'e1000e',network:'Offline'}]};
 await checkHardware(binary,hw,promisify(execFile));
 execFileSync(path.join(runtime,'qemu-img.exe'),['create','-f','qcow2','disk.qcow2','64M'],{cwd,windowsHide:true});
 const protectedFirmware=profile==='windows10-uefi'&&process.env.VIRTUFOLD_SMOKE_SECURE==='1';let dependencies;
 if(profile==='windows10-uefi'){dependencies=protectedFirmware?await protectedFirmwareDependencies(runtime,binary):await firmwareDependencies(runtime);if(protectedFirmware)await provisionProtectedFirmware(cwd,dependencies);else await provisionFirmware(cwd,dependencies);}
 const guest=spawn(binary,['-L',path.join(runtime,'share'),'-uuid',id,'-accel',accelerator,...(cpuModel?['-cpu',cpuModel]:[]),'-m',iso?'4096':'512','-smp','2','-display','gtk,window-close=off',...await firmwareArgs(cwd,profile,{protectedFirmware,codeSha256:dependencies?.codeSha256}),...hardwareArgs(hw,false,null,{},id),...(iso?['-cdrom',iso]:[]),'-qmp','stdio'],{cwd,windowsHide:true,env:environment});
 const closed=once(guest,'close');let stderr='';guest.stderr.on('data',d=>stderr+=d);guest.stdin.on('error',()=>{});
 const lines=createInterface({input:guest.stdout});const iterator=lines[Symbol.asyncIterator]();
 async function reply(){for(;;){const {value,done}=await iterator.next();if(done)throw Error('QEMU exited: '+stderr);const message=JSON.parse(value);if(!message.event)return message;}}
 let seq=0;
 async function execute(command,args){guest.stdin.write(JSON.stringify({execute:command,arguments:args,id:++seq})+'\n');const msg=await reply();assert.ok('return' in msg,JSON.stringify(msg));return msg.return;}
 const timer=setTimeout(()=>guest.kill(),bootMilliseconds+30000);
 try{
  assert.ok((await reply()).QMP);await execute('qmp_capabilities');
  if(process.env.VIRTUFOLD_SMOKE_SEND_KEY==='1')for(let n=0;n<8;n++){await new Promise(r=>setTimeout(r,1500));await execute('send-key',{keys:[{type:'qcode',data:'spc'}]});}
  await new Promise(r=>setTimeout(r,bootMilliseconds));assert.equal((await execute('query-status')).running,true);
  await openConsole(guest.pid);
  await openExistingConsole(id);
  const image=path.join(cwd,'firmware.png');await execute('screendump',{filename:image,format:'png'});assert.ok((await stat(image)).size>1000);
  if(profile==='windows10-uefi')assert.ok((await stat(path.join(cwd,protectedFirmware?'uefi-vars.json':'uefi-vars.fd'))).size>0);
  await execute('quit');assert.equal((await closed)[0],0);
  result.checks.push({profile,protectedFirmware,consoleActivation:true,firmwareScreenshot:image,stderr});
 }finally{clearTimeout(timer);if(guest.exitCode===null)guest.kill();await closed;}
}
await writeFile(path.join(root,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({root,...result},null,2));
