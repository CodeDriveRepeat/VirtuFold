import test from 'node:test';
import assert from 'node:assert/strict';
import {hardwareFor,validateHardware,hardwareArgs,checkHardware,macFor} from '../scripts/hardware.mjs';
import {firmwareDependencies,provisionFirmware,firmwareArgs,validateRdpPort,guestRequirements,protectedFirmwareDependencies,provisionProtectedFirmware} from '../scripts/firmware.mjs';
import {openConsole,consoleDisplay,consoleInput} from '../scripts/console.mjs';
import {mkdtemp,mkdir,writeFile,readFile,rm,unlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';

const base={version:1,controller:'virtio',display:'VGA',bootOrder:'dc',nics:[{model:'e1000e',network:'Internet (NAT)'},{model:'rtl8139',network:'Offline'}]};
test('legacy profiles keep their hardware, and multiple NICs use distinct backends',()=>{
 assert.equal(hardwareFor({media:true,network:'Offline'}).controller,'virtio');
 const args=hardwareArgs(base,true,13389);
 assert.ok(args.includes('user,id=net0,hostfwd=tcp:127.0.0.1:13389-:3389'));
 assert.ok(args.includes('rtl8139,id=nic1'));
 assert.ok(args.includes('installer.iso'));
 assert.ok(!hardwareArgs(base,false).includes('installer.iso'));
 const twoNat={...base,nics:[base.nics[0],base.nics[0]]};
 assert.equal(hardwareArgs(twoNat,false,13389).filter(a=>a.includes('hostfwd')).length,1);
 assert.throws(()=>validateHardware({...base,nics:[{model:'arbitrary',network:'Offline'}]}));
 assert.throws(()=>validateHardware({...base,extraArguments:'-incoming tcp:0:42'}));
 assert.throws(()=>validateHardware({...base,nics:Array(9).fill(base.nics[0])}));
});
test('installed QEMU must support every requested device',async()=>{
 await assert.rejects(checkHardware('fixture',base,async()=>({stdout:'name "VGA"\nname "e1000e"'})),/rtl8139/);
 await checkHardware('fixture',base,async()=>({stdout:'name "VGA"\nname "e1000e"\nname "rtl8139"'}));
});
test('NVMe requires runtime support and retains disk serials when attachments change',async()=>{
 const a='12345678-1234-4321-8765-123456789abc',b='22345678-1234-4321-8765-123456789abc';
 const h={...base,controller:'nvme',nics:[],disks:[{id:a,size:8},{id:b,size:8}]};
 const devices=hardwareArgs(h,false,null,{},'vm').filter(value=>value.startsWith('nvme,'));
 const reduced=hardwareArgs({...h,disks:[h.disks[1]]},false,null,{},'vm').filter(value=>value.startsWith('nvme,'));
 assert.equal(devices.length,3);assert.equal(new Set(devices.map(value=>value.split('serial=')[1])).size,3);
 assert.equal(devices[2].split('serial=')[1],reduced[1].split('serial=')[1]);
 assert.equal(devices[0],reduced[0]);
 await assert.rejects(checkHardware('fixture',h,async()=>({stdout:'name "VGA"'})),/nvme/);
 await checkHardware('fixture',h,async()=>({stdout:'name "VGA"\nname "nvme"'}));
});
test('UEFI files are copied per VM and variable changes survive subsequent launches',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-firmware-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const code=path.join(root,'code.fd'),vars=path.join(root,'vars.fd');
 await writeFile(code,'code');await writeFile(vars,'template');
 const deps=await firmwareDependencies(root,{VIRTUFOLD_UEFI_CODE:code,VIRTUFOLD_UEFI_VARS:vars});assert.equal(deps.available,true);
 await provisionFirmware(root,deps);await writeFile(path.join(root,'uefi-vars.fd'),'guest boot entries');
 const args=await firmwareArgs(root,'windows10-uefi');assert.ok(args.includes('if=pflash,format=raw,unit=1,file=uefi-vars.fd'));
 assert.equal(await readFile(path.join(root,'uefi-vars.fd'),'utf8'),'guest boot entries');assert.equal(await readFile(vars,'utf8'),'template');
 const missing=await firmwareDependencies(root,{});assert.equal(missing.available,false);assert.match(missing.reason,/VIRTUFOLD_UEFI_CODE/);
});
test('console activation identifies only the supervised process and never invokes a shell command string',async()=>{
  let calls=0;
 await openConsole(123,'win32',async(binary,args)=>{calls++;assert.equal(binary,path.win32.join(process.env.SystemRoot||process.env.WINDIR||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'));assert.ok(args.includes('-EncodedCommand'));const script=Buffer.from(args.at(-1),'base64').toString('utf16le');assert.match(script,/\$owner -eq 123/);assert.match(script,/ShowWindowAsync/);});
 assert.equal(calls,1);await assert.rejects(openConsole('1;bad','win32'),/identity/);
});
test('RDP forwarding ports are explicitly configured and bounded',()=>{
 assert.equal(validateRdpPort(null),null);assert.equal(validateRdpPort(13389),13389);
 for(const port of [0,3389.1,65536,'3389','/admin'])assert.throws(()=>validateRdpPort(port));
});
test('graphical console dependency is checked and closing a display cannot power off the guest',async()=>{
 assert.deepEqual(await consoleDisplay('fixture',async()=>({stdout:'none gtk sdl'}),'win32'),['-display','gtk,window-close=off']);
 await assert.rejects(consoleDisplay('fixture',async()=>({stdout:'none'}),'win32'),/GTK or SDL/);
});
test('legacy NIC identity and explicit MAC addresses survive unrelated hardware edits',()=>{
 const legacy=hardwareFor({media:true,network:'Internet (NAT)'});
 assert.equal(legacy.nics[0].mac,'52:54:00:12:34:56');assert.equal(hardwareFor({network:'Offline'}).nics.length,0);
 assert.ok(hardwareArgs(legacy,true,null,{},'new-identity').some(a=>a.includes('mac=52:54:00:12:34:56')));
 const id='12345678-1234-4321-8765-123456789abc';assert.equal(macFor('vm',id),macFor('vm',id));
 assert.throws(()=>validateHardware({...base,nics:[{...base.nics[0],mac:'ff:ff:ff:ff:ff:ff'}]}),/unicast/);
});
test('a compiled TPM backend alone never qualifies the Windows 11 profile',async()=>{
 const present=await guestRequirements('fixture',async()=>({stdout:'emulator',stderr:''}));assert.equal(present.windows11.available,false);assert.equal(present.windows11.tpmEmulator,true);
 const missing=await guestRequirements('fixture',async()=>{throw Error('invalid option');});assert.equal(missing.windows11.tpmEmulator,false);assert.equal(missing.windows11.available,false);assert.match(missing.windows11.reason,/TPM emulator backend/);
});

test('browser pointer requires both an absolute tablet and its USB controller',async()=>{
 const devices=await consoleInput('fixture',async()=>({stdout:'name "qemu-xhci"\nname "usb-tablet"'}));
 assert.ok(devices.includes('usb-tablet,bus=console_usb.0,id=console_pointer'));
 for(const available of ['qemu-xhci','usb-tablet'])await assert.rejects(consoleInput('fixture',async()=>({stdout:'name "'+available+'"'})),/Browser console pointer input requires QEMU device/);
});

test('protected firmware requires matching digests and device support, preserves guest variables and never repairs them',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-secure-firmware-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const runtime=path.join(root,'runtime'),vm=path.join(root,'vm');await mkdir(path.join(runtime,'share'),{recursive:true});await mkdir(vm);
 const files={};for(const [name,contents] of [['share/virtufold-secure-code.fd','code'],['share/virtufold-secure-vars.json','{"version":2,"variables":[]}']]){await writeFile(path.join(runtime,name),contents);files[name]={bytes:Buffer.byteLength(contents),sha256:createHash('sha256').update(contents).digest('hex')};}
 await writeFile(path.join(runtime,'virtufold-runtime.json'),JSON.stringify({version:1,secureBoot:{model:'uefi-vars-x64',code:'share/virtufold-secure-code.fd',template:'share/virtufold-secure-vars.json',firmwareFixes:['virt-mm-snp-probe-guard']},files}));
 const deps=await protectedFirmwareDependencies(runtime,'fixture',async()=>({stdout:'name "uefi-vars-x64"'}));assert.equal(deps.available,true,deps.reason);
 await provisionProtectedFirmware(vm,deps);await writeFile(path.join(vm,'uefi-vars.json'),'guest-owned variables');
 await assert.rejects(firmwareArgs(vm,'windows11',{codeSha256:deps.codeSha256,qualifiedCodeSha256:'a'.repeat(64)}),/coordinated firmware migration/);
 assert.equal(await readFile(path.join(vm,'uefi-vars.json'),'utf8'),'guest-owned variables');
 assert.ok((await firmwareArgs(vm,'windows11')).includes('uefi-vars-x64,jsonfile=uefi-vars.json,force-secure-boot=on,use-pio=on'));assert.equal(await readFile(path.join(vm,'uefi-vars.json'),'utf8'),'guest-owned variables');
 await firmwareArgs(vm,'windows11',{codeSha256:deps.codeSha256});await writeFile(path.join(vm,'uefi-code.fd'),'changed code');await assert.rejects(firmwareArgs(vm,'windows11',{codeSha256:deps.codeSha256}),/firmware code changed/);
 await assert.rejects(provisionProtectedFirmware(vm,deps),{code:'EEXIST'});
 await unlink(path.join(vm,'uefi-vars.json'));await assert.rejects(firmwareArgs(vm,'windows11'),/will not be regenerated/);
 assert.equal((await protectedFirmwareDependencies(runtime,'fixture',async()=>({stdout:'name "VGA"'}))).available,false);
 await writeFile(path.join(runtime,'share/virtufold-secure-code.fd'),'bad!');assert.equal((await protectedFirmwareDependencies(runtime,'fixture',async()=>({stdout:'name "uefi-vars-x64"'}))).available,false);
});
