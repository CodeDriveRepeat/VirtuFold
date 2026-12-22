// Attach a lifetime-scoped power request to an already running owned acceptance
// supervisor. This makes no persistent power-plan or host security changes.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {holdWindowsPower} from '../../apps/desktop/scripts/windows-power.mjs';
const id=process.argv[2];assert.match(id,/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
const root=fileURLToPath(new URL('../../',import.meta.url)),binary=path.join(root,'.native-build/qemu-11.2-build/qemu-system-x86_64.exe');
const run=promisify(execFile),powershell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
const query=`$ErrorActionPreference='Stop';$all=@(Get-CimInstance Win32_Process);$guests=@($all|Where-Object {$_.Name -eq 'qemu-system-x86_64.exe' -and $_.CommandLine -match '-uuid\\s+${id}(?:\\s|$)'});if($guests.Count -ne 1){exit 2};$guest=$guests[0];$parent=$all|Where-Object ProcessId -eq $guest.ParentProcessId;if($guest.ExecutablePath -ne '${binary.replaceAll("'","''")}' -or $parent.CommandLine -notmatch 'native[\\/]tests[\\/]windows-install.mjs'){throw 'Not an owned acceptance process'};@{pid=$parent.ProcessId;created=$parent.CreationDate.ToUniversalTime().ToString('o')}|ConvertTo-Json -Compress`;
async function owner(){const {stdout}=await run(powershell,['-NoProfile','-EncodedCommand',Buffer.from(query,'utf16le').toString('base64')],{windowsHide:true,timeout:10000});return JSON.parse(stdout);}
const expected=await owner(),power=await holdWindowsPower();
assert.ok(Number.isInteger(expected.pid)&&expected.pid>0);
const watch=`$p=Get-CimInstance Win32_Process -Filter 'ProcessId=${expected.pid}';if(!$p -or $p.CommandLine -notmatch 'native[\\/]tests[\\/]windows-install.mjs'){exit 2};@{pid=$p.ProcessId;created=$p.CreationDate.ToUniversalTime().ToString('o')}|ConvertTo-Json -Compress`;
async function supervisor(){const {stdout}=await run(powershell,['-NoProfile','-EncodedCommand',Buffer.from(watch,'utf16le').toString('base64')],{windowsHide:true,timeout:10000});return JSON.parse(stdout);}
console.log(JSON.stringify({id,supervisorPid:expected.pid,powerHeld:power.active}));
try{while(true){await delay(5000);let current;try{current=await supervisor();}catch{break;}if(current.pid!==expected.pid||current.created!==expected.created)break;}}
finally{await power.close();console.log(JSON.stringify({id,powerReleased:true}));}
