// Fast real standard-token and image-lock check before the full package build.
import assert from 'node:assert/strict';
import {mkdir,copyFile,writeFile} from 'node:fs/promises';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const output=path.resolve(process.argv[2]),app=path.join(output,'image-lock-fixture'),execute=promisify(execFile);
assert.equal(process.platform,'win32');assert.match(process.env.USERNAME??'',/^vfqa[a-f0-9]{10}$/i);await mkdir(app,{recursive:true});await copyFile(process.execPath,path.join(app,'node.exe'));
const guard=fileURLToPath(new URL('../../apps/desktop/scripts/windows-installer-guard.ps1',import.meta.url)),powershell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
const run=()=>execute(powershell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',guard,'-AppRoot',app],{windowsHide:true,timeout:30000,maxBuffer:65536});
const clean=JSON.parse((await run()).stdout.replace(/^\uFEFF/,''));assert.equal(clean.administrator,false);
const child=spawn(path.join(app,'node.exe'),['-e',"process.stdout.write('ready\\n');setInterval(()=>{},1000);"],{stdio:['ignore','pipe','pipe'],windowsHide:true});const closed=once(child,'close');
try{await once(child.stdout,'data');await assert.rejects(run(),error=>/still running|in use/.test(error.stderr));assert.equal(child.exitCode,null);}finally{if(child.exitCode===null)child.kill();await closed;}
await run();await writeFile(path.join(output,'standard-smoke.json'),JSON.stringify({schemaVersion:1,platform:'win32',administrator:false,liveImageRefused:true,stoppedImageAccepted:true,hostReboot:false}));
