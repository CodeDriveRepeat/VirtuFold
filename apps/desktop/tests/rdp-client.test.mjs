import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {rdpClientStatus} from '../scripts/rdp-client.mjs';
test('enhanced sessions use the Windows system client and explain missing prerequisites',()=>{
 const installed=rdpClientStatus('win32',{WINDIR:'C:\\Windows'},()=>true);
 assert.equal(installed.executable,'C:\\Windows\\System32\\mstsc.exe');assert.equal(installed.available,true);
 const missing=rdpClientStatus('win32',{WINDIR:'C:\\Windows'},()=>false);
 assert.equal(missing.available,false);assert.match(missing.reason,/VirtuFold Windows installer/);
 assert.equal(rdpClientStatus('darwin',{},()=>true).available,false);
});
test('Windows setup installs a missing RDP client and checks its Microsoft signature',{skip:process.platform!=='win32'},async()=>{
 const result=await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('./rdp-prerequisite-fixture.ps1',import.meta.url))],{windowsHide:true,timeout:15000});
 assert.match(result.stdout,/PASS RDP prerequisite/);
});
