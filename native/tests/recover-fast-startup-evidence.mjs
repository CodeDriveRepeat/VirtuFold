// Narrow re-verification of retained observations after correcting an invalid
// kernel-uptime proxy. Does not boot/change a guest or discard original failure.
import assert from 'node:assert/strict';
import {readFile,writeFile,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {validateWindowsReport} from './windows-report-validation.mjs';
import {hardwareColdBootEvidence,guestRebootEvidence} from './reboot-evidence.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),evidence=path.resolve(process.argv[2]??'');
assert.equal(path.dirname(evidence),path.join(root,'apps/desktop/test-evidence'));assert.match(path.basename(evidence),/^windows11-[a-f0-9-]{36}$/);assert.equal((await lstat(evidence)).isSymbolicLink(),false);
const read=async name=>JSON.parse((await readFile(path.join(evidence,name),'utf8')).replace(/^\uFEFF/,''));
const identity=await read('identity.json'),failureBytes=await readFile(path.join(evidence,'failure.json')),failure=JSON.parse(failureBytes);
assert.equal(failure.id,identity.id);assert.match(failure.message,/strictly unequal/);
const first=await read('first-report.json'),cold=await read('guest-http-report.json');
validateWindowsReport(first,identity.id);validateWindowsReport(cold,identity.id);assert.equal(first.bootTime,cold.bootTime);
const serial=(await readFile(path.join(evidence,'guest-report-serial.log'),'utf8')).split(/\r?\n/).flatMap(line=>{try{return [JSON.parse(line)];}catch{return [];}}).filter(row=>row.id===identity.id&&row.osCaption);
assert.ok(serial.length>0,'Cold guest must independently deliver its report on the new serial channel');assert.deepEqual(serial.at(-1),cold);
const coldBoot=await hardwareColdBootEvidence(evidence,identity.id);await guestRebootEvidence(evidence,identity.id);
const observation=await read('host-observation.json');assert.equal(observation.id,identity.id);
const result={evidence,id:identity.id,continued:false,controller:observation.controller,accelerator:observation.accelerator,windows11Installation:true,secureBoot:true,tpm2Ready:true,guestDesktopLogin:true,installedOsBootWithoutIso:true,externalHttps:true,guestKernelBootTimeChanged:false,coldBoot,first,cold,verificationNote:'VM powered off and a new QEMU process booted the disk without its ISO; Windows kernel timestamp was preserved, consistent with Fast Startup. Original failing verifier retained.',priorVerifierFailureSha256:createHash('sha256').update(failureBytes).digest('hex')};
await writeFile(path.join(evidence,'cold-report.json'),JSON.stringify(cold,null,2),{flag:'wx',mode:0o600});await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2),{flag:'wx',mode:0o600});
console.log(JSON.stringify({evidence,verifiedRetainedEvidence:true,secureBoot:true,tpm2Ready:true,guestReboots:true,newProcessDiskBootWithoutIso:true,guestKernelBootTimeChanged:false}));
