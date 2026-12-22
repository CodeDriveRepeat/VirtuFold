import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {windowsBootstrap} from '../../../native/tests/windows-bootstrap.mjs';
import {fileURLToPath} from 'node:url';
const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',uri='http://10.0.2.2:43210/'+'0'.repeat(64);
test('guest reporter registers at logon and preserves observable failures',{skip:process.platform!=='win32'},async()=>{
 const result=await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('./windows-report-bootstrap-fixture.ps1',import.meta.url))],{windowsHide:true,timeout:15000});
 assert.match(result.stdout,/PASS guest bootstrap/);
});
test('acceptance bootstrap rejects unowned identities and callbacks',()=>{
 for(const invalid of ["';Write-Host injected;#",'not-a-uuid'])assert.throws(()=>windowsBootstrap(invalid,uri));
 for(const invalid of [uri.replace('10.0.2.2','localhost'),uri+'?unsafe=yes',uri+'#fragment',uri.replace('http:','https:'),uri.replace('10.0.2.2','user@10.0.2.2')])assert.throws(()=>windowsBootstrap(id,invalid));
});
test('Windows specialize locates exactly one matching medium and registers without running the reporter',{skip:process.platform!=='win32'},async t=>{
 const directory=await mkdtemp(path.join(tmpdir(),'virtufold-bootstrap-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const media=path.join(directory,'media'),other=path.join(directory,'other');await mkdir(media);await mkdir(other);
 await writeFile(path.join(media,'virtufold-test-media.json'),JSON.stringify({id}));await writeFile(path.join(other,'virtufold-test-media.json'),JSON.stringify({id:'unowned'}));
 // Only this inert fixture can be invoked; no guest/host settings are touched.
 await writeFile(path.join(media,'guest-report.ps1'),`param($TestId,$ReportUri,[switch]$Bootstrap,[switch]$RegisterOnly)\nif($TestId -ne '${id}' -or !$Bootstrap -or !$RegisterOnly){throw 'Unexpected execution context'}\nWrite-Output 'PASS registered exact owned medium'`);
 const {script,launcher,fileName,command}=windowsBootstrap(id,uri);assert.ok(command.length<=259);
 await writeFile(path.join(media,fileName),script);
 const quote=value=>"'"+value.replaceAll("'","''")+"'";
 const run=async roots=>promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand',Buffer.from(`$ErrorActionPreference='Stop';function Get-PSDrive { param($PSProvider) ${roots.map(root=>`[pscustomobject]@{Root=${quote(root+path.sep)}}`).join(';')} };${launcher}`,'utf16le').toString('base64')],{windowsHide:true,timeout:15000});
 assert.match((await run([other,media])).stdout,/PASS registered exact owned medium/);
 await assert.rejects(run([other]));
 await assert.rejects(run([media,media]));
});
