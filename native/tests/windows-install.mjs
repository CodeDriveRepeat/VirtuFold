// Microsoft-supported unattended deployment in an isolated evaluation VM.
// No hardware-check bypasses, physical disks, host credentials, or host UEFI edits.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {once} from 'node:events';
import {promisify} from 'node:util';
import {mkdir,writeFile,readFile,copyFile,rename,lstat,appendFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {randomUUID,randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
import {monitor} from '../../apps/desktop/scripts/qmp.mjs';
import {nativeTpmStatus,provisionTpm,tpmArgs} from '../../apps/desktop/scripts/tpm.mjs';
import {verifyRdpAuthentication} from './rdp-authentication.mjs';
import {reportReceiver} from './report-receiver.mjs';
import {windowsBootstrap} from './windows-bootstrap.mjs';
import {holdWindowsPower} from '../../apps/desktop/scripts/windows-power.mjs';
import {hardwareColdBootEvidence} from './reboot-evidence.mjs';
import {validateWindowsReport} from './windows-report-validation.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const binary=path.join(root,'.native-build/qemu-11.2-build/qemu-system-x86_64.exe');
const imageTool=path.join(root,'.native-build/qemu-11.2-build/qemu-img.exe');
const tpmRuntime=path.join(root,'.native-build/tpm-build/Release');
const reportSource=await readFile(path.join(root,'native/tests/windows-guest-report.ps1'),'utf8');
const payloadPrefix='VirtuFoldAcceptance:',reportPayload=Buffer.from(reportSource,'utf8').toString('base64');
const firmware=path.join(root,'.native-build/edk2-pv/Build/OvmfX64/RELEASE_VS2022/FV/OVMF.fd');
const iso=path.join(root,'.native-build/windows11-26h2-eval.iso');
const irqchip=process.env.VIRTUFOLD_TEST_IRQCHIP??'default';assert.ok(['default','off'].includes(irqchip));
const accelerator=process.env.VIRTUFOLD_TEST_ACCELERATOR??'whpx';assert.ok(['whpx','tcg'].includes(accelerator));
const hyperv=process.env.VIRTUFOLD_TEST_HYPERV??'auto';assert.ok(['auto','off'].includes(hyperv));
const cpuModel=process.env.VIRTUFOLD_TEST_CPU??(accelerator==='tcg'?'max':'host');assert.ok(['host','host,-tsc-deadline','max'].includes(cpuModel));
const tpmModel=process.env.VIRTUFOLD_TEST_TPM_MODEL??'tpm-crb';assert.ok(['tpm-crb','tpm-tis'].includes(tpmModel));
const variableTransport=process.env.VIRTUFOLD_TEST_VARIABLE_TRANSPORT??'pio';assert.ok(['mmio','pio'].includes(variableTransport));
const controller=process.env.VIRTUFOLD_TEST_CONTROLLER??'sata';assert.ok(['sata','nvme'].includes(controller));
const continueSetup=process.argv[2]==='--continue-setup',continued=process.argv[2]==='--continue'||continueSetup;
const firstBootMinutes=Number(process.env.VIRTUFOLD_TEST_INSTALL_MINUTES??(continued&&!continueSetup?30:90));assert.ok(Number.isInteger(firstBootMinutes)&&firstBootMinutes>=10&&firstBootMinutes<=180);
assert.ok(!process.argv[2]||continued,'Use --continue or --continue-setup with an owned evidence directory');
const evidence=continued?path.resolve(process.argv[3]??''):path.join(root,'apps/desktop/test-evidence','windows11-'+randomUUID());
assert.equal(path.dirname(evidence),path.join(root,'apps/desktop/test-evidence'));assert.match(path.basename(evidence),/^windows11-[a-f0-9-]{36}$/);
const media=path.join(evidence,'setup-media');if(!continued)await mkdir(media,{recursive:true});
if(continued)assert.equal((await lstat(evidence)).isSymbolicLink(),false);
const previous=continued?JSON.parse(await readFile(path.join(evidence,'identity.json'),'utf8')):null;
const memory=Number(process.env.VIRTUFOLD_TEST_RAM??previous?.memory??(continued?4096:8192));assert.ok(Number.isInteger(memory)&&memory>=4096&&memory<=32768);
const id=previous?.id??randomUUID(),password=randomBytes(24).toString('base64url')+'!9aA';assert.match(id,/^[a-f0-9-]{36}$/);
let rdpPort=previous?.rdpPort;
if(!continued){const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');rdpPort=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));}
assert.ok(Number.isInteger(rdpPort)&&rdpPort>1023&&rdpPort<65536);
process.env.PATH=path.join(root,'.native-build/msys64/ucrt64/bin')+path.delimiter+process.env.PATH;
const receiver=await reportReceiver(evidence,id);
let power;
try{
power=await holdWindowsPower();
if(!continued){
await writeFile(path.join(evidence,'credentials.private.json'),JSON.stringify({user:'VirtuFoldTest',password}),{mode:0o600});
await writeFile(path.join(evidence,'identity.json'),JSON.stringify({id,rdpPort,memory}));
await writeFile(path.join(media,'virtufold-test-media.json'),JSON.stringify({id}));
await copyFile(path.join(root,'native/tests/windows-guest-report.ps1'),path.join(media,'guest-report.ps1'));
const component=name=>`name="${name}" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS"`;
// Register reporting in Windows' SYSTEM-context specialize pass. First-logon
// command execution and SMBIOS extraction are no longer prerequisites for new
// installs. Existing continuation retains its original cached setup commands.
const {xml:xmlBootstrap,fileName:bootstrapFile,script:bootstrapScript}=windowsBootstrap(id,receiver.guestUri);
await writeFile(path.join(media,bootstrapFile),bootstrapScript);
await writeFile(path.join(media,'Autounattend.xml'),`<?xml version="1.0" encoding="utf-8"?>
<unattend xmlns="urn:schemas-microsoft-com:unattend" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
<settings pass="windowsPE">
 <component ${component('Microsoft-Windows-International-Core-WinPE')}><SetupUILanguage><UILanguage>en-US</UILanguage></SetupUILanguage><InputLocale>en-US</InputLocale><SystemLocale>en-US</SystemLocale><UILanguage>en-US</UILanguage><UserLocale>en-US</UserLocale></component>
 <component ${component('Microsoft-Windows-Setup')}>
  <DiskConfiguration><Disk wcm:action="add"><DiskID>0</DiskID><WillWipeDisk>true</WillWipeDisk><CreatePartitions>
   <CreatePartition wcm:action="add"><Order>1</Order><Type>EFI</Type><Size>260</Size></CreatePartition>
   <CreatePartition wcm:action="add"><Order>2</Order><Type>MSR</Type><Size>16</Size></CreatePartition>
   <CreatePartition wcm:action="add"><Order>3</Order><Type>Primary</Type><Extend>true</Extend></CreatePartition>
  </CreatePartitions><ModifyPartitions>
   <ModifyPartition wcm:action="add"><Order>1</Order><PartitionID>1</PartitionID><Format>FAT32</Format><Label>System</Label></ModifyPartition>
   <ModifyPartition wcm:action="add"><Order>2</Order><PartitionID>3</PartitionID><Format>NTFS</Format><Label>Windows</Label><Letter>C</Letter></ModifyPartition>
  </ModifyPartitions></Disk><WillShowUI>OnError</WillShowUI></DiskConfiguration>
  <ImageInstall><OSImage><InstallFrom><MetaData wcm:action="add"><Key>/IMAGE/INDEX</Key><Value>1</Value></MetaData></InstallFrom><InstallTo><DiskID>0</DiskID><PartitionID>3</PartitionID></InstallTo><WillShowUI>OnError</WillShowUI></OSImage></ImageInstall>
  <UserData><AcceptEula>true</AcceptEula><FullName>VirtuFold Test</FullName><Organization>VirtuFold acceptance</Organization></UserData>
 </component>
</settings>
<settings pass="specialize"><component ${component('Microsoft-Windows-Shell-Setup')}><ComputerName>VirtuFoldTest</ComputerName><TimeZone>UTC</TimeZone></component>
 <component ${component('Microsoft-Windows-Deployment')}><RunSynchronous><RunSynchronousCommand wcm:action="add"><Order>1</Order><Description>Register owned guest acceptance report</Description><Path>${xmlBootstrap}</Path></RunSynchronousCommand></RunSynchronous></component>
</settings>
<settings pass="oobeSystem"><component ${component('Microsoft-Windows-International-Core')}><InputLocale>en-US</InputLocale><SystemLocale>en-US</SystemLocale><UILanguage>en-US</UILanguage><UserLocale>en-US</UserLocale></component>
 <component ${component('Microsoft-Windows-Shell-Setup')}>
  <OOBE><HideEULAPage>true</HideEULAPage><HideOnlineAccountScreens>true</HideOnlineAccountScreens><HideWirelessSetupInOOBE>true</HideWirelessSetupInOOBE><ProtectYourPC>1</ProtectYourPC></OOBE>
  <UserAccounts><LocalAccounts><LocalAccount wcm:action="add"><Name>VirtuFoldTest</Name><DisplayName>VirtuFold Test</DisplayName><Group>Administrators</Group><Password><Value>${password}</Value><PlainText>true</PlainText></Password></LocalAccount></LocalAccounts></UserAccounts>
  <AutoLogon><Username>VirtuFoldTest</Username><Enabled>true</Enabled><LogonCount>2</LogonCount><Password><Value>${password}</Value><PlainText>true</PlainText></Password></AutoLogon>
 </component>
</settings></unattend>`);
await promisify(execFile)(imageTool,['create','-f','qcow2',path.join(evidence,'disk.qcow2'),'64G'],{windowsHide:true});
await copyFile(path.join(root,'.native-build/firmware/secure-vars-pv.json'),path.join(evidence,'vars.json'));
await provisionTpm(evidence,id,await nativeTpmStatus(tpmRuntime,binary));
}else{
 // Never recreate a disk, TPM or variable store during continuation. The live
 // TPM lock still prevents concurrent use if another process owns this guest.
 for(const file of ['disk.qcow2','vars.json','NVChip','tpm.json'])assert.equal((await lstat(path.join(evidence,file))).isFile(),true);
 if(continueSetup){const {stdout}=await promisify(execFile)(imageTool,['map','--output=json',path.join(evidence,'disk.qcow2')],{windowsHide:true,timeout:30000});assert.ok(JSON.parse(stdout).every(extent=>extent.zero===true&&extent.data===false),'Installer retry is allowed only on an entirely zero, unwritten test disk');}
 await rename(path.join(evidence,'guest-report-serial.log'),path.join(evidence,'previous-serial-'+randomUUID()+'.log')).catch(error=>{if(error.code!=='ENOENT')throw error;});
}
console.log(JSON.stringify({evidence,id,continued,memory,controller,accelerator,irqchip,hyperv,cpuModel,tpmModel,variableTransport,stage:'Installing or continuing Windows 11 26H2 with Secure Boot and TPM; credentials remain private'}));
async function boot(installation,minutes){
 receiver.reset();
 const attempt=randomUUID(),journal=path.join(evidence,'boot-'+attempt+'.ndjson');let journalWork=Promise.resolve(),journalError;
 function observe(data){journalWork=journalWork.then(()=>appendFile(journal,JSON.stringify({at:new Date().toISOString(),id,...data})+'\n',{mode:0o600})).catch(error=>{journalError=error;});}
 const args=['-L',path.join(root,'.native-build/qemu-11.2/pc-bios'),'-machine','q35'+(irqchip==='off'?',kernel-irqchip=off':''),'-accel',accelerator+(accelerator==='whpx'&&hyperv==='off'?',hyperv=off':''),'-cpu',cpuModel,'-m',String(memory),'-smp','4','-uuid',id,'-name','VirtuFold Windows 11 acceptance',...(continued?['-smbios','type=11,value='+payloadPrefix+reportPayload]:[]),'-display','none','-device','VGA','-bios',firmware,
 '-device','uefi-vars-x64,jsonfile=vars.json,force-secure-boot=on'+(variableTransport==='pio'?',use-pio=on':''),...(await tpmArgs(evidence,id,{tpm:'tpm-crb'},tpmRuntime,binary)).map(arg=>arg==='tpm-crb,tpmdev=vtpm'?tpmModel+',tpmdev=vtpm':arg),
 '-drive','file=disk.qcow2,if=none,id=os,format=qcow2','-device','ich9-ahci,id=storage','-device',controller==='nvme'?'nvme,drive=os,serial=VirtuFoldAcceptance,bootindex=2':'ide-hd,drive=os,bus=storage.0,bootindex=2',
 ...(installation?['-drive',`file=${iso.replaceAll('\\','/').replaceAll(',',',,')},if=none,id=iso,media=cdrom,format=raw,readonly=on`,'-device','ide-cd,drive=iso,bus=storage.1,bootindex=1']:[]),
 '-drive',`file=fat:16:${media.replaceAll('\\','/').replaceAll(',',',,')},format=raw,readonly=on,if=none,id=setup`,'-device','qemu-xhci,id=usb','-device','usb-storage,drive=setup,bus=usb.0,removable=on',
 '-serial','file:guest-report-serial.log',
 '-netdev',`user,id=network,hostfwd=tcp:127.0.0.1:${rdpPort}-:3389`,'-device','e1000e,netdev=network','-qmp','stdio'];
 const child=spawn(binary,args,{cwd:evidence,windowsHide:true});const qmp=monitor(child,180000),closed=once(child,'close');
 observe({phase:'launch',pid:child.pid,installation,continued,controller,accelerator,variableTransport,powerRequestActive:power.active});
 const events=createInterface({input:child.stdout});
 events.on('line',line=>{try{const message=JSON.parse(line);if(['RESET','SHUTDOWN','STOP','RESUME','GUEST_PANICKED'].includes(message.event))observe({event:message.event,guest:message.data?.guest,reason:message.data?.reason});}catch{}});
 child.once('exit',(code,signal)=>observe({phase:'exit',code,signal}));
 let stderr='';child.stderr.on('data',b=>stderr+=b);
 const timer=setTimeout(()=>child.kill(),(minutes+2)*60*1000);
 try{
  await qmp.ready(id);
  if(installation){const initialSize=(await lstat(path.join(evidence,'disk.qcow2'))).size;for(let n=0;n<30;n++){await delay(1500);if((await lstat(path.join(evidence,'disk.qcow2'))).size>initialSize)break;await qmp.execute('send-key',{keys:[{type:'qcode',data:'spc'}]});}}
  let report;const deadline=Date.now()+minutes*60*1000;let snapshot=0;
  while(Date.now()<deadline){
   report=receiver.latest();if(report)break;
   try{const lines=(await readFile(path.join(evidence,'guest-report-serial.log'),'utf8')).split(/\r?\n/);for(const line of lines){try{const candidate=JSON.parse(line);if(candidate.id===id&&candidate.osCaption)report=candidate;}catch{}}if(report)break;}catch(error){if(error.code!=='ENOENT')throw error;}
   if(child.exitCode!==null)throw Error('Windows acceptance guest exited: '+stderr);
   if(journalError)throw journalError;
   if(Date.now()-snapshot>30000){observe({phase:'status',status:await qmp.status(),diskBytes:(await lstat(path.join(evidence,'disk.qcow2'))).size});await qmp.execute('screendump',{filename:path.join(evidence,installation?'install-screen.png':'installed-screen.png'),format:'png'});snapshot=Date.now();}
   await delay(2000);
  }
  assert.ok(report,'Windows did not complete its installation/login acceptance report');
  await qmp.execute('screendump',{filename:path.join(evidence,installation?'first-desktop.png':'cold-desktop.png'),format:'png'});
  if(process.env.VIRTUFOLD_TEST_RDP==='1'){
   const rdp=await verifyRdpAuthentication({evidence,id,port:rdpPort,report,qmp});
   await writeFile(path.join(evidence,installation?'first-rdp-auth.json':'cold-rdp-auth.json'),JSON.stringify(rdp,null,2));
  }
  await qmp.control('shutdown');await closed;
  await writeFile(path.join(evidence,installation?'install-stderr.log':'coldboot-stderr.log'),stderr);
  return report;
 }finally{clearTimeout(timer);if(child.exitCode===null&&child.signalCode===null)child.kill();await closed.catch(()=>{});events.close();await journalWork;await writeFile(path.join(evidence,'boot-'+attempt+'-stderr.log'),stderr);await writeFile(path.join(evidence,installation?'install-stderr.log':'coldboot-stderr.log'),stderr);}
}
function validate(report){
 validateWindowsReport(report,id);
}
const first=await boot(!continued||continueSetup,firstBootMinutes);validate(first);
await writeFile(path.join(evidence,'first-report.json'),JSON.stringify(first,null,2));
await rename(path.join(evidence,'guest-report-serial.log'),path.join(evidence,'first-serial.log'));
console.log(JSON.stringify({evidence,stage:'Installed desktop verified; cold booting without the installation ISO'}));
const cold=await boot(false,10);await writeFile(path.join(evidence,'cold-report.json'),JSON.stringify(cold,null,2));validate(cold);
const coldBoot=await hardwareColdBootEvidence(evidence,id);
const result={evidence,id,continued,controller,memory,accelerator,windows11Installation:true,secureBoot:true,tpm2Ready:true,guestDesktopLogin:true,installedOsBootWithoutIso:true,externalHttps:true,guestKernelBootTimeChanged:cold.bootTime!==first.bootTime,coldBoot,first,cold};
await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({evidence,id,windows11Installation:true,installedOsBootWithoutIso:true}));
}catch(error){
 const message=String(error.message??error).replaceAll(receiver.guestUri,'[private callback]').replaceAll(password,'[private credential]');
 await writeFile(path.join(evidence,'failure.json'),JSON.stringify({id,controller,accelerator,accepted:false,message,statePreserved:true},null,2));
 throw Error(message);
}finally{await power?.close();await receiver.close();}
