// Guest-requested EFI runtime reset under enforced Secure Boot in a fresh VM.
// Uses only the existing disposable probe certificate; never changes host trust.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {mkdir,copyFile,readFile,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {monitor} from '../../apps/desktop/scripts/qmp.mjs';
import {nativeTpmStatus,provisionTpm,tpmArgs} from '../../apps/desktop/scripts/tpm.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),run=promisify(execFile);
const build=path.join(root,'.native-build'),probe=path.join(build,'runtime-reset-probe'),original=path.join(build,'firmware-probe');
const binary=path.join(build,'qemu-11.2-build/qemu-system-x86_64.exe'),runtime=path.join(build,'tpm-build/Release');
process.env.PATH=path.join(build,'msys64/ucrt64/bin')+path.delimiter+process.env.PATH;
await run(path.join(build,'msys64/ucrt64/bin/openssl.exe'),['pkcs12','-export','-inkey',path.join(original,'test-key.pem'),'-in',path.join(original,'test-cert.pem'),'-out',path.join(probe,'test-signing.pfx'),'-passout','pass:'],{windowsHide:true});
await copyFile(path.join(probe,'unsigned.efi'),path.join(probe,'signed.efi'));
await run('C:/Program Files (x86)/Windows Kits/10/bin/10.0.22621.0/x64/signtool.exe',['sign','/fd','SHA256','/f',path.join(probe,'test-signing.pfx'),path.join(probe,'signed.efi')],{windowsHide:true});
const evidence=path.join(root,'apps/desktop/test-evidence','runtime-reset-'+randomUUID()),id=randomUUID();await mkdir(path.join(evidence,'media/EFI/BOOT'),{recursive:true});
await writeFile(path.join(evidence,'identity.json'),JSON.stringify({id}));
await copyFile(path.join(original,'signed-vars.json'),path.join(evidence,'vars.json'));
await copyFile(path.join(probe,'signed.efi'),path.join(evidence,'media/EFI/BOOT/BOOTX64.EFI'));
await provisionTpm(evidence,id,await nativeTpmStatus(runtime,binary));
const media=path.join(evidence,'media').replaceAll('\\','/').replaceAll(',',',,');
const args=['-machine','q35','-accel','whpx','-cpu','host','-smp','4','-m','512','-nodefaults','-display','none','-device','VGA','-uuid',id,'-L',path.join(build,'qemu-11.2/pc-bios'),'-bios',path.join(build,'edk2-pv/Build/OvmfX64/RELEASE_VS2022/FV/OVMF.fd'),'-device','uefi-vars-x64,jsonfile=vars.json,force-secure-boot=on,use-pio=on','-drive',`if=none,id=probe,file=fat:16:${media},format=raw,readonly=on`,'-device','qemu-xhci,id=usb','-device','usb-storage,drive=probe,bus=usb.0,bootindex=1',...await tpmArgs(evidence,id,{tpm:'tpm-crb'},runtime,binary),'-debugcon','file:probe.log','-global','isa-debugcon.iobase=0x402','-qmp','stdio'];
const child=spawn(binary,args,{cwd:evidence,windowsHide:true}),qmp=monitor(child,15000),closed=once(child,'close'),events=[];
const lines=createInterface({input:child.stdout});lines.on('line',line=>{try{const message=JSON.parse(line);if(message.event)events.push({event:message.event,data:message.data});}catch{}});
let stderr='',output='';child.stderr.on('data',data=>stderr+=data);const timer=setTimeout(()=>child.kill(),60000);
const result={evidence,id,accelerator:'whpx',secureBoot:true,runtimeReset:false};
try{
 await qmp.ready(id);const deadline=Date.now()+45000;
 while(Date.now()<deadline){output=await readFile(path.join(evidence,'probe.log'),'utf8').catch(()=>'');if(output.includes('VF_RUNTIME_RESET_RESUMED'))break;if(child.exitCode!==null)throw Error('Probe exited: '+stderr);await delay(200);}
 for(const marker of ['VF_EXIT_BOOT_SERVICES_OK','VIRTUAL_MAP_OK=1','RUNTIME_SECUREBOOT=1','VF_GUEST_RESET_REQUEST','VF_RUNTIME_RESET_RESUMED'])assert.ok(output.includes(marker),'Missing '+marker+': '+output);
 assert.ok(events.some(event=>event.event==='RESET'&&event.data?.guest===true),'Guest reset event required');assert.equal(await qmp.status(),'running');
 result.runtimeReset=true;await qmp.quit();await closed;
}catch(error){result.error=String(error.message);process.exitCode=1;}
finally{clearTimeout(timer);if(child.exitCode===null&&child.signalCode===null)child.kill();await closed.catch(()=>{});lines.close();await writeFile(path.join(evidence,'qemu-stderr.log'),stderr);await writeFile(path.join(evidence,'result.json'),JSON.stringify({...result,events},null,2));console.log(JSON.stringify(result));}
