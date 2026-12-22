// Enforced guest Secure Boot acceptance. No host UEFI/trust-store operations.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile,readFile,copyFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createServer} from 'node:net';
import {monitor} from '../../apps/desktop/scripts/qmp.mjs';
import {nativeTpmStatus,provisionTpm,tpmArgs} from '../../apps/desktop/scripts/tpm.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const binary=path.join(root,'.native-build/qemu-11.2-build/qemu-system-x86_64.exe');
const runtime=path.join(root,'.native-build/tpm-build/Release');
const firmware=process.env.VIRTUFOLD_TEST_FIRMWARE?path.resolve(process.env.VIRTUFOLD_TEST_FIRMWARE):path.join(root,'.native-build/edk2-pv/Build/OvmfX64/RELEASE_VS2022/FV/OVMF.fd');
const probe=path.join(root,'.native-build/firmware-probe');
const variableTransport=process.env.VIRTUFOLD_TEST_VARIABLE_TRANSPORT??'mmio';assert.ok(['mmio','pio'].includes(variableTransport));
const evidence=path.join(root,'apps/desktop/test-evidence','secure-boot-'+randomUUID());await mkdir(evidence,{recursive:true});
process.env.PATH=path.join(root,'.native-build/msys64/ucrt64/bin')+path.delimiter+process.env.PATH;
const tpm=await nativeTpmStatus(runtime,binary);assert.equal(tpm.available,true,tpm.reason);
async function boot(name,{secure,signed,reuse=false,warmReset=false}){
 const dir=path.join(evidence,name);await mkdir(dir,{recursive:true});
 const identity=path.join(dir,'identity.json');let id;
 if(reuse)id=JSON.parse(await readFile(identity,'utf8')).id;
 else{
  id=randomUUID();await writeFile(identity,JSON.stringify({id}));
  if(secure)await copyFile(signed?path.join(probe,'signed-vars.json'):path.join(root,'.native-build/firmware/secure-vars-pv.json'),path.join(dir,'vars.json'));
  else await writeFile(path.join(dir,'vars.json'),JSON.stringify({version:2,variables:[]}));
  const media=path.join(dir,'media','EFI','BOOT');await mkdir(media,{recursive:true});
  await copyFile(path.join(probe,signed?'signed.efi':'unsigned.efi'),path.join(media,'BOOTX64.EFI'));
  await provisionTpm(dir,id,tpm);
 }
 const log=path.join(dir,'probe.log');await writeFile(log,'');
 const fat=path.join(dir,'media').replaceAll('\\','/').replaceAll(',',',,');
 const server=warmReset?createServer():null;let socket,accepted;
 if(server){server.listen(0,'127.0.0.1');await once(server,'listening');accepted=once(server,'connection');}
 const args=['-machine','q35','-accel','whpx','-cpu','host','-m','512','-nodefaults','-display','none','-device','VGA','-uuid',id,
  '-L',path.join(process.env.ProgramFiles||'C:/Program Files','qemu/share'),'-bios',firmware,
  '-device',`uefi-vars-x64,jsonfile=vars.json,force-secure-boot=${secure?'on':'off'}${variableTransport==='pio'?',use-pio=on':''}`,
  '-drive',`if=none,id=probe,file=fat:16:${fat},format=raw,readonly=on`,'-device','qemu-xhci,id=usb','-device','usb-storage,drive=probe,bus=usb.0,bootindex=1',
  ...await tpmArgs(dir,id,{tpm:'tpm-crb'},runtime,binary),...(server?['-qtest',`tcp:127.0.0.1:${server.address().port}`,'-qtest-log','NUL']:[]),'-debugcon','file:probe.log','-global','isa-debugcon.iobase=0x402','-qmp','stdio'];
 const child=spawn(binary,args,{cwd:dir,windowsHide:true});let stderr='';child.stderr.on('data',b=>stderr+=b);
 const closed=once(child,'close'),qmp=monitor(child,10000),timer=setTimeout(()=>child.kill(),60000);
 try{
  await qmp.ready(id);
  if(server){let timeout;try{[socket]=await Promise.race([accepted,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Qtest connection timed out')),5000);})]);}finally{clearTimeout(timeout);}server.close();socket.on('error',()=>{});}
  let output='';const deadline=Date.now()+20000;
  while(Date.now()<deadline){output=await readFile(log,'utf8').catch(()=>'');if(output.includes('VF_PROBE_END'))break;if(child.exitCode!==null)throw Error('Guest exited: '+stderr);await delay(100);}
  assert.equal(await qmp.status(),'running');
  await qmp.execute('screendump',{filename:path.join(dir,'screen.png'),format:'png'});
  if(secure&&!signed)assert.ok(!output.includes('VF_PROBE_BEGIN'),'An unsigned EFI application must not execute under enrolled Secure Boot');
  else{
   assert.match(output,/VF_PROBE_END/,'Firmware did not run the probe: '+output.slice(-2000));
   assert.ok(output.includes(`SECUREBOOT=${secure?1:0}`),output);assert.ok(output.includes(`SETUPMODE=${secure?0:1}`),output);
   assert.ok(output.includes('TPM2_PRESENT=1'),output);assert.ok(output.includes('PERSISTED_VALUE_WRITTEN=1'),output);
   if(reuse)assert.ok(output.includes('PERSISTED_VALUE_FOUND=1'),output);
  }
  if(warmReset){
   await qmp.execute('stop');
   // Pinned OVMF places its SNP descriptor at 0x80d000; SvsmSize is +328.
   // This is ordinary RAM in this disposable, non-SNP WHPX guest. Simulate
   // OS memory left across warm reset; never touch any host or TPM state.
   let timeout;const reply=once(socket,'data');socket.write('writeq 0x80d148 0x1\n');
   try{const [bytes]=await Promise.race([reply,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Qtest RAM write timed out')),5000);})]);assert.match(bytes.toString(),/^OK/);}finally{clearTimeout(timeout);}
   await qmp.execute('system_reset');await qmp.execute('cont');
   const deadline=Date.now()+20000;while(Date.now()<deadline){output=await readFile(log,'utf8');if(output.split('VF_PROBE_END').length>=3)break;await delay(100);}
   assert.equal(output.split('VF_PROBE_END').length,3,'Warm reset failed after ordinary RAM reuse');
   assert.equal(output.split('SECUREBOOT=1').length,3);assert.ok(output.includes('PERSISTED_VALUE_FOUND=1'));
  }
  await qmp.quit();await closed;
  await writeFile(path.join(dir,'qemu-stderr.log'),stderr);return {name,secure,signed,reuse,warmReset,probeExecuted:output.includes('VF_PROBE_END')};
 }finally{clearTimeout(timer);socket?.destroy();if(server?.listening)server.close();if(child.exitCode===null&&child.signalCode===null)child.kill();await closed.catch(()=>{});}
}
const cases=[];
cases.push(await boot('unsigned-control',{secure:false,signed:false}));
cases.push(await boot('unsigned-rejected',{secure:true,signed:false}));
cases.push(await boot('signed-accepted',{secure:true,signed:true}));
cases.push(await boot('signed-accepted',{secure:true,signed:true,reuse:true}));
cases.push(await boot('warm-reset-memory-reuse',{secure:true,signed:true,warmReset:true}));
const result={evidence,accelerator:'whpx',variableTransport,enforcedSecureBoot:true,realGuestTpmEnumeration:true,persistentHostVariables:true,cases};
await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
