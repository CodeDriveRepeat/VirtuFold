// Runs from the installer's neutral temporary copy of Node and these modules,
// never from an application executable which setup is about to replace.
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {withUpdateMaintenance,assertUpdateQuiescent} from './update-quiescence.mjs';
import {processStartIdentity,machineIdentity,hostBootIdentity} from './owned-lock.mjs';
import {verifyUpdateBundle} from './update-manifest.mjs';
import {prepareInstallerState,commitInstallerState,recoverInstallerState,rollbackCommittedInstallerState,requireInstallerRecoveryOwner,installerState,assertInstallerLaunchAllowed,beginInstallerRemoval} from './windows-installer-state.mjs';
const requestFile=path.resolve(process.argv[2]||''),request=JSON.parse(await readFile(requestFile,'utf8')),execute=promisify(execFile);
if(process.platform!=='win32'||request.version!==1||!['install','uninstall','recover','package-rollback'].includes(request.operation)||!Number.isSafeInteger(request.installerPid)||request.installerPid<1||!path.isAbsolute(request.appRoot)||!path.isAbsolute(request.home))throw Error('Invalid Windows installer request');
const appRoot=path.resolve(request.appRoot),home=path.resolve(request.home),script=fileURLToPath(new URL('./windows-installer-guard.ps1',import.meta.url));
const powershell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
async function status(phase,error){const file=requestFile+'.status',temporary=file+'.tmp';await writeFile(temporary,JSON.stringify({version:1,phase,pid:process.pid,error}),{mode:0o600});await rename(temporary,file);}
async function guard(action='inspect',snapshot){
 const args=['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-Action',action,'-AppRoot',appRoot,'-InstallerPid',String(request.installerPid)];
 if(action==='restore-registration'){const file=requestFile+'.registration';await writeFile(file,JSON.stringify(snapshot),{mode:0o600});args.push('-SnapshotPath',file);}
 const result=await execute(powershell,args,{windowsHide:true,timeout:30000,maxBuffer:65536});return action==='inspect'?JSON.parse(result.stdout.replace(/^\uFEFF/,'').trim()):null;
}
let parentStart,prepared=false;
try{
 for(const reserved of [home,path.join(home,'VMs'),path.join(home,'.virtufold')]){
  const target=appRoot.toLowerCase(),protectedPath=reserved.toLowerCase();
  if(target===protectedPath||protectedPath.startsWith(target+path.sep)||target.startsWith(protectedPath+path.sep)&&reserved!==home)throw Error('Application installation must not overlap VM or maintenance data');
 }
 parentStart=await processStartIdentity(request.installerPid);if(!parentStart||parentStart!==request.installerStart)throw Error('Cannot identify the original installer process');
 const transaction={pid:request.installerPid,start:parentStart,host:await machineIdentity(),boot:await hostBootIdentity()};
 const recovery={appRoot,restoreRegistration:snapshot=>guard('restore-registration',snapshot),assertRecoveryAllowed:state=>requireInstallerRecoveryOwner(state,{transaction,processStart:processStartIdentity})};
 await recovery.assertRecoveryAllowed({setupOwner:transaction});
 await guard();
 await withUpdateMaintenance(home,async()=>{
  await assertUpdateQuiescent(home,{backend:'direct',stopIdleNetworks:true});await guard();
  if(request.operation==='uninstall'){
   const state=await installerState(appRoot);if(!state||!['committed','rolled-back'].includes(state.phase))throw Error('Finish or recover Windows Setup before removing the application');
   await recoverInstallerState(recovery);await assertInstallerLaunchAllowed(appRoot);
  }
  if(request.operation==='recover'){await recoverInstallerState(recovery);await status('released');return;}
  if(request.operation==='package-rollback'){await rollbackCommittedInstallerState(recovery);await status('released');return;}
  if(request.operation==='install'){
   await recoverInstallerState(recovery);
   if(!/^\d+$/.test(request.payloadBytes??'')||!/^[a-f0-9]{64}$/.test(request.expectedManifestSha256??''))throw Error('The installer payload identity is incomplete');
   await mkdir(path.dirname(appRoot),{recursive:true});const inspected=await guard();await prepareInstallerState({...recovery,setupOwner:transaction,registration:inspected.registration,requiredBytes:BigInt(request.payloadBytes),restoreRegistration:snapshot=>guard('restore-registration',snapshot),checkpoint:async phase=>{if(phase==='prepared')await guard();}});
   await guard();await assertUpdateQuiescent(home,{backend:'direct',stopIdleNetworks:true});
  }
  prepared=true;await status('ready');let lastParentCheck=0,commitAttempted=false,removalBegun=false;
  for(;;){
   let command;try{command=JSON.parse(await readFile(requestFile+'.command','utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
   if(command?.action==='beginremoval'&&request.operation==='uninstall'&&!removalBegun){
    if(await processStartIdentity(request.installerPid)!==parentStart)throw Error('The uninstaller stopped before removal admission');
    await guard();await assertUpdateQuiescent(home,{backend:'direct',stopIdleNetworks:true});
    await beginInstallerRemoval({...recovery,setupOwner:transaction});removalBegun=true;await status('removing');
   }
   if(command?.action==='commit'&&request.operation==='install'&&!commitAttempted){
    commitAttempted=true;
    try{await commitInstallerState({appRoot,validate:root=>verifyUpdateBundle(root,request.expectedManifestSha256,{installed:true})});prepared=false;await status('committed');return;}
    catch(error){await status('commit-failed',error.message);}
   }
   if(command?.action==='rollback'||command?.action==='release'){
    if(request.operation==='install'&&prepared)await recoverInstallerState(recovery);
    prepared=false;await status('released');return;
   }
   if(Date.now()-lastParentCheck>2000){lastParentCheck=Date.now();if(await processStartIdentity(request.installerPid)!==parentStart){if(request.operation==='install'&&prepared)await recoverInstallerState(recovery);prepared=false;await status('parent-exited');return;}}
   await delay(150);
  }
 });
}catch(error){await status('error',String(error.message||error));process.exitCode=1;}
