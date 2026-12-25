// Fast real standard-token and image-lock check before the full package build.
import assert from 'node:assert/strict';
import {mkdir,copyFile,writeFile,readFile,rename} from 'node:fs/promises';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {machineIdentity,hostBootIdentity,processStartIdentity} from '../../apps/desktop/scripts/owned-lock.mjs';
import {prepareInstallerState,commitInstallerState,installerState,assertInstallerLaunchAllowed} from '../../apps/desktop/scripts/windows-installer-state.mjs';
const output=path.resolve(process.argv[2]),app=path.join(output,'image-lock-fixture'),execute=promisify(execFile);
assert.equal(process.platform,'win32');assert.match(process.env.USERNAME??'',/^vfqa[a-f0-9]{10}$/i);await mkdir(app,{recursive:true});await copyFile(process.execPath,path.join(app,'node.exe'));
const guard=fileURLToPath(new URL('../../apps/desktop/scripts/windows-installer-guard.ps1',import.meta.url)),powershell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
const run=()=>execute(powershell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',guard,'-AppRoot',app],{windowsHide:true,timeout:30000,maxBuffer:65536});
const clean=JSON.parse((await run()).stdout.replace(/^\uFEFF/,''));assert.equal(clean.administrator,false);
const child=spawn(path.join(app,'node.exe'),['-e',"process.stdout.write('ready\\n');setInterval(()=>{},1000);"],{stdio:['ignore','pipe','pipe'],windowsHide:true});const closed=once(child,'close');
try{await once(child.stdout,'data');await assert.rejects(run(),error=>/still running|in use/.test(error.stderr));assert.equal(child.exitCode,null);}finally{if(child.exitCode===null)child.kill();await closed;}
await run();
// Preflight is cancellable. Persist removal ownership only after Inno's
// confirmed usUninstall event; a dead helper must never admit file deletion.
const protocolApp=path.join(output,'removal-protocol-app'),protocolHome=path.join(output,'removal-protocol-home');await mkdir(protocolHome);
const transaction={pid:process.pid,start:await processStartIdentity(process.pid),host:await machineIdentity(),boot:await hostBootIdentity()};assert.ok(transaction.start&&transaction.host&&transaction.boot);
await prepareInstallerState({appRoot:protocolApp,setupOwner:transaction});await mkdir(protocolApp);await commitInstallerState({appRoot:protocolApp});
const worker=fileURLToPath(new URL('../../apps/desktop/scripts/windows-installer-worker.mjs',import.meta.url));
async function removalAttempt(name,begin){
 const request=path.join(output,name+'.json');await writeFile(request,JSON.stringify({version:1,operation:'uninstall',appRoot:protocolApp,home:protocolHome,installerPid:process.pid,installerStart:transaction.start}));
 const child=spawn(process.execPath,[worker,request],{windowsHide:true,stdio:['ignore','pipe','pipe']});let errors='';child.stderr.on('data',chunk=>errors+=chunk);const exit=once(child,'close');
 async function status(wanted){const deadline=Date.now()+45000;while(Date.now()<deadline){try{const value=JSON.parse(await readFile(request+'.status','utf8'));if(value.phase==='error')throw Error(value.error);if(value.phase===wanted)return value;}catch(error){if(error.code!=='ENOENT')throw error;}if(child.exitCode!==null)throw Error('Removal helper exited: '+errors);await delay(100);}throw Error('Removal helper timed out at '+wanted);}
 async function command(action){await writeFile(request+'.command.tmp',JSON.stringify({action}));await rename(request+'.command.tmp',request+'.command');}
 try{await status('ready');await assertInstallerLaunchAllowed(protocolApp);assert.ok(!(await installerState(protocolApp)).uninstallOwner);
  if(begin){await command('beginremoval');await status('removing');await assert.rejects(assertInstallerLaunchAllowed(protocolApp),/removal/);assert.deepEqual((await installerState(protocolApp)).uninstallOwner,transaction);}
  await command('release');await status('released');assert.equal((await exit)[0],0,errors);
  if(!begin)await assertInstallerLaunchAllowed(protocolApp);else await assert.rejects(assertInstallerLaunchAllowed(protocolApp),/removal/);
 }finally{if(child.exitCode===null){child.kill();await exit;}}
}
await removalAttempt('cancelled-uninstall',false);await removalAttempt('confirmed-uninstall',true);
// Use the real Inno executable with explicitly inert fixture files to verify
// entry-point expansion and the two-phase uninstaller before the heavy build.
assert.ok(process.env.WINDOWS_SYNTAX_INSTALLER);const installedFixture=path.join(output,'inno-fixture');
await execute(process.env.WINDOWS_SYNTAX_INSTALLER,['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/SP-','/TASKS=','/DIR='+installedFixture,'/LOG='+path.join(output,'fixture-install.log')],{timeout:120000,windowsHide:true,maxBuffer:65536});
assert.equal((await installerState(installedFixture)).phase,'committed');
const liveFixture=spawn(path.join(installedFixture,'node.exe'),['-e',"process.stdout.write('ready\\n');setInterval(()=>{},1000);"],{windowsHide:true,stdio:['ignore','pipe','pipe']}),fixtureClosed=once(liveFixture,'close');
try{await once(liveFixture.stdout,'data');
 await assert.rejects(execute(path.join(installedFixture,'unins000.exe'),['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/LOG='+path.join(output,'fixture-uninstall-refused.log')],{timeout:45000,windowsHide:true,maxBuffer:65536}),error=>Number.isInteger(error.code)&&error.code>0&&!error.killed);
 assert.match(await readFile(path.join(output,'fixture-uninstall-refused.log'),'utf8'),/application processes are still running/i);assert.equal(liveFixture.exitCode,null);await assertInstallerLaunchAllowed(installedFixture);
}finally{if(liveFixture.exitCode===null)liveFixture.kill();await fixtureClosed;}
await execute(path.join(installedFixture,'unins000.exe'),['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/LOG='+path.join(output,'fixture-uninstall.log')],{timeout:120000,windowsHide:true,maxBuffer:65536});
await assert.rejects(readFile(path.join(installedFixture,'node.exe')));
await writeFile(path.join(output,'standard-smoke.json'),JSON.stringify({schemaVersion:1,platform:'win32',administrator:false,liveImageRefused:true,stoppedImageAccepted:true,cancelledUninstallLeavesApplicationUsable:true,confirmedRemovalPersistsOwner:true,actualInnoFixtureInstallAndUninstall:true,silentUninstallRefusesLiveImageWithoutDialog:true,hostReboot:false}));
