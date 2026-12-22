import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
test('optional Windows SSH setup preserves policy and scopes new access',{skip:process.platform!=='win32'},async()=>{
 const result=await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('./ssh-prerequisite-fixture.ps1',import.meta.url))],{windowsHide:true,timeout:15000,env:{...process.env,PSModulePath:(process.env.SystemRoot||'C:\\Windows')+'\\System32\\WindowsPowerShell\\v1.0\\Modules'}});
 assert.match(result.stdout,/PASS SSH prerequisite/);
});
test('SSH installation is explicit and elevated separately from the per-user app',async()=>{
 const setup=await readFile(new URL('../packaging/windows.iss',import.meta.url),'utf8');
 assert.match(setup,/PrivilegesRequired=lowest/);
 assert.match(setup,/Name: "ssh";[^\n]+Flags: unchecked/);
 assert.match(setup,/Source: "ensure-ssh.ps1"; Flags: dontcopy/);
 assert.match(setup,/WizardIsTaskSelected\('ssh'\)/);
 assert.match(setup,/ShellExec\('runas'/);
 assert.match(setup,/Windows Hello PIN/);
});
