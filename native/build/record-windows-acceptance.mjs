// Convert observed local guest checks into a digest-bound development record.
// This is neither authenticated provenance nor installer/release qualification.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {windows11CoreFiles} from '../../apps/desktop/scripts/firmware.mjs';
import {guestRebootEvidence,hardwareColdBootEvidence} from '../tests/reboot-evidence.mjs';
import {validateWindowsReport} from '../tests/windows-report-validation.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),file=path.resolve(process.argv[2]??'');
assert.equal(path.dirname(path.dirname(file)),path.join(root,'apps/desktop/test-evidence'));assert.equal(path.basename(file),'result.json');assert.match(path.basename(path.dirname(file)),/^windows11-[a-f0-9-]{36}$/);
const bytes=await readFile(file),result=JSON.parse(bytes),observation=JSON.parse((await readFile(path.join(path.dirname(file),'host-observation.json'),'utf8')).replace(/^\uFEFF/,''));
assert.equal(observation.version,1);assert.equal(observation.id,result.id);assert.ok(['whpx','tcg'].includes(observation.accelerator));
assert.ok(['sata','nvme'].includes(observation.controller));if(result.controller)assert.equal(result.controller,observation.controller);if(result.accelerator)assert.equal(result.accelerator,observation.accelerator);
assert.equal(observation.machine,'q35');assert.equal(observation.tpm,'tpm-crb');assert.equal(observation.variableTransport,'pio');assert.equal(observation.cpu,observation.accelerator==='whpx'?'host':'max');
for(const key of ['windows11Installation','secureBoot','tpm2Ready','guestDesktopLogin','installedOsBootWithoutIso','externalHttps'])assert.equal(result[key],true,key);
for(const report of [result.first,result.cold]){
 assert.equal(report.secureBoot,true);assert.equal(report.tpmPresent,true);assert.equal(report.tpmReady,true);assert.match(report.tpmSpec,/2\.0/);assert.match(report.osCaption,/Windows 11/);assert.equal(report.displayVersion,'26H2');assert.equal(report.desktopExplorerRunning,true);assert.equal(report.rdpEnabled,true);assert.equal(report.rdpNlaRequired,true);assert.equal(report.externalHttpsStatus,200);
}
validateWindowsReport(result.first,result.id);validateWindowsReport(result.cold,result.id);
const coldBootEvidence=await hardwareColdBootEvidence(path.dirname(file),result.id);
assert.match(result.first.user??'',/\\VirtuFoldTest$/i);assert.match(result.cold.user??'',/\\VirtuFoldTest$/i);
const rebootEvidence=await guestRebootEvidence(path.dirname(file),result.id);
const sources={'qemu-system-x86_64.exe':'.native-build/qemu-11.2-build/qemu-system-x86_64.exe','virtufold-tpm.dll':'.native-build/tpm-build/Release/virtufold-tpm.dll','share/virtufold-secure-code.fd':'.native-build/edk2-pv/Build/OvmfX64/RELEASE_VS2022/FV/OVMF.fd','share/virtufold-secure-vars.json':'.native-build/firmware/secure-vars-pv.json'};
for(const name of ['efi-e1000e.rom','vgabios-stdvga.bin','kvmvapic.bin'])sources['share/'+name]='.native-build/qemu-11.2/pc-bios/'+name;
const files={};for(const name of windows11CoreFiles){const hash=createHash('sha256').update(await readFile(path.join(root,sources[name]))).digest('hex');assert.equal(hash,observation.files[name],'Core input changed since the observed guest execution');files[name]=hash;}
const record={version:1,scope:'Unsigned local guest workflow evidence; clean installer and release qualification remain separate',guest:'Windows 11 Enterprise 26H2',secureBoot:true,tpm2Ready:true,guestDesktopLogin:true,guestReboot:true,rebootEvidence,installedOsBootWithoutIso:true,coldBootEvidence,guestKernelBootTimeChanged:result.cold.bootTime!==result.first.bootTime,controller:observation.controller,accelerators:[observation.accelerator],evidenceSha256:createHash('sha256').update(bytes).digest('hex'),files};
const output=path.join(path.dirname(file),'runtime-acceptance.json');await writeFile(output,JSON.stringify(record,null,2),{flag:'wx'});console.log(JSON.stringify({output,accelerators:record.accelerators,scope:record.scope}));
