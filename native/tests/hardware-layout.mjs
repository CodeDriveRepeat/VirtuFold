// Opt-in real QEMU device wiring check; no existing guest or host disk is used.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {hardwareArgs,checkHardware} from '../../apps/desktop/scripts/hardware.mjs';
import {protectedFirmwareDependencies,provisionProtectedFirmware,firmwareArgs} from '../../apps/desktop/scripts/firmware.mjs';
import {runtimeEnvironment} from '../../apps/desktop/scripts/runtime-env.mjs';
import {monitor} from '../../apps/desktop/scripts/qmp.mjs';
assert.equal(process.platform,'win32');
const root=fileURLToPath(new URL('../../',import.meta.url)),runtime=path.resolve(process.argv[2]??'');
const binary=path.join(runtime,'qemu-system-x86_64.exe'),run=promisify(execFile);
const evidence=path.join(root,'apps/desktop/test-evidence','hardware-'+randomUUID());await mkdir(evidence);
const firmware=await protectedFirmwareDependencies(runtime,binary);assert.equal(firmware.available,true,firmware.reason);
const env=await runtimeEnvironment(binary,{cache:path.join(evidence,'runtime-cache')});
const checks=[];
for(const controller of ['sata','nvme']){
 const dir=path.join(evidence,controller);await mkdir(dir);const id=randomUUID();
 await writeFile(path.join(dir,'identity.json'),JSON.stringify({id}));
 await provisionProtectedFirmware(dir,firmware);
 const disks=Array.from({length:4},()=>({id:randomUUID(),size:1}));
 await run(path.join(runtime,'qemu-img.exe'),['create','-f','qcow2','disk.qcow2','64G'],{cwd:dir,windowsHide:true,timeout:10000});
 for(const disk of disks)await run(path.join(runtime,'qemu-img.exe'),['create','-f','qcow2','data-'+disk.id+'.qcow2','1G'],{cwd:dir,windowsHide:true,timeout:10000});
 const iso=Buffer.alloc(65536);iso.write('CD001',32769);await writeFile(path.join(dir,'installer.iso'),iso);
 const hardware={version:1,controller,display:'VGA',bootOrder:'dc',disks,nics:Array.from({length:8},(_,index)=>({id:randomUUID(),model:['e1000e','rtl8139','virtio-net-pci'][index%3],network:'Offline'}))};
 await checkHardware(binary,hardware,run);
 const args=['-L',path.join(runtime,'share'),'-uuid',id,'-accel','whpx','-cpu','host','-m','512','-smp','2','-display','none',...await firmwareArgs(dir,'windows10-uefi',{protectedFirmware:true,codeSha256:firmware.codeSha256}),...hardwareArgs(hardware,true,null,{},id),'-qmp','stdio'];
 const child=spawn(binary,args,{cwd:dir,env,windowsHide:true}),closed=once(child,'close'),qmp=monitor(child,15000);
 let stderr='';child.stderr.on('data',data=>stderr=(stderr+data).slice(-16384));
 const timer=setTimeout(()=>child.kill(),30000);
 try{
  await qmp.ready(id);const blocks=await qmp.execute('query-block');
  assert.equal(blocks.length,6,'System disk, four data disks and optical media must all be attached');
  assert.equal(blocks.filter(block=>block.inserted?.drv==='qcow2').length,5);
  const serials=[];
  if(controller==='nvme')for(const device of ['nvme_system',...disks.map((_,index)=>'nvme_data'+index)])serials.push(await qmp.execute('qom-get',{path:'/machine/peripheral/'+device,property:'serial'}));
  if(serials.length)assert.equal(new Set(serials).size,5);
  const nics=await qmp.execute('query-rx-filter');
  // query-rx-filter is model-specific; instantiated PCI devices are checked below.
  const pci=JSON.stringify(await qmp.execute('query-pci'));
  for(let index=0;index<8;index++)assert.ok(pci.includes('nic'+index),'Missing instantiated NIC '+index);
  checks.push({controller,blockDevices:blocks.length,nics:8,nvmeSerials:serials,observedFilterDevices:nics.length});
  await qmp.quit();assert.equal((await closed)[0],0);
 }finally{clearTimeout(timer);if(child.exitCode===null&&child.signalCode===null)child.kill();await closed.catch(()=>{});await writeFile(path.join(dir,'qemu-stderr.log'),stderr);}
}
const result={evidence,accelerator:'whpx',checks,scope:'Native QEMU wiring only; no guest OS disk I/O or hot-plug acceptance'};
await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
