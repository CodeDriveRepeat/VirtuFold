// Explicit real application/profile check after a runtime has guest acceptance.
// Isolated home, blank owned disk, offline NIC; does not install another OS.
import assert from 'node:assert/strict';
import os from 'node:os';
import {syncBuiltinESMExports} from 'node:module';
import {mkdir,writeFile,readFile,access} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
assert.equal(process.platform,'win32');
const runtime=path.resolve(process.argv[2]??'');process.env.VIRTUFOLD_QEMU_DIR=runtime;
const root=path.resolve('test-evidence','windows11-profile-'+randomUUID());await mkdir(root,{recursive:true});
const original=os.homedir;os.homedir=()=>root;syncBuiltinESMExports();
let direct,id,started=false;const result={root,runtime,guestOsBooted:false,ownedVmRemoved:false};
try{
 ({direct}=await import('../scripts/direct.mjs'));
 const inventory=await direct('inventory');assert.equal(inventory.guestRequirements.windows11.available,true,inventory.guestRequirements.windows11.reason);
 assert.ok(inventory.guestRequirements.windows11.accelerators.includes('whpx'));
 const iso=path.join(root,'fixture.iso'),bytes=Buffer.alloc(65536);bytes.write('CD001',32769);await writeFile(iso,bytes);
 ({id}=await direct('create',null,{name:'Windows11QualifiedProfile',guestProfile:'windows11',secureBoot:true,iso,cpu:4,ram:8192,size:64,network:'Offline',accelerator:'whpx'}));
 let row=(await direct('list')).find(row=>row.id===id);assert.equal(row.guestProfile,'windows11');assert.equal(row.hardware.tpm,'tpm-crb');assert.equal(row.hardware.controller,inventory.guestRequirements.windows11.controller);
 const directory=path.join(root,'VMs/VirtuFold',id),profile=JSON.parse(await readFile(path.join(directory,'machine.json'),'utf8'));assert.equal(profile.firmwareConfig.mode,'protected-uefi');assert.equal(profile.firmwareConfig.transport,'pio');
 await assert.rejects(direct('configure',id,{cpu:4,ram:8192,hardware:{...row.hardware,tpm:'none'}}),/persistent TPM/);
 await direct('eject',id);started=true;await direct('start',id);
 row=(await direct('list')).find(row=>row.id===id);assert.equal(row.state,'running');assert.equal(row.remoteConsoleAvailable,true);result.profileCreatedAndBooted=true;result.protectedFirmware=true;result.mandatoryTpm=true;result.consoleAvailable=true;
 await access(path.join(directory,'NVChip'));await access(path.join(directory,'uefi-vars.json'));
}catch(error){result.error=String(error.message);process.exitCode=1;}
finally{
 if(id){
  try{
   if(started){
    const script=`$ErrorActionPreference='Stop';$all=@(Get-CimInstance Win32_Process);$guests=@($all|Where-Object {$_.Name -eq 'qemu-system-x86_64.exe' -and $_.CommandLine -match '-uuid\\s+${id}(?:\\s|$)'});if($guests.Count -gt 1){throw 'Ambiguous owned guest'};foreach($guest in $guests){$parent=$all|Where-Object ProcessId -eq $guest.ParentProcessId;if($guest.ExecutablePath -ne '${path.join(runtime,'qemu-system-x86_64.exe').replaceAll("'","''")}' -or !$parent.CommandLine.Contains('scripts\\supervisor.mjs')){throw 'Ownership mismatch'};$process=Get-Process -Id $guest.ProcessId;Stop-Process -Id $guest.ProcessId -Force;if(!$process.WaitForExit(10000)){throw 'Owned guest has not stopped'}}`;
    await promisify(execFile)(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,timeout:20000,env:{...process.env,PSModulePath:path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/Modules')}});
    for(let n=0;n<100;n++){try{await access(path.join(root,'VMs/VirtuFold',id,'running.lock'));await delay(100);}catch{break;}}
   }
   await direct('remove',id);result.ownedVmRemoved=true;
  }catch(error){result.cleanupError=String(error.message);process.exitCode=1;}
 }
 os.homedir=original;syncBuiltinESMExports();await writeFile(path.join(root,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}
