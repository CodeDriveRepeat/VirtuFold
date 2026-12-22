import {existsSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {validateRdpPort} from './firmware.mjs';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {rdpClientStatus} from './rdp-client.mjs';
import path from 'node:path';
const windowsPowerShell=()=>path.win32.join(process.env.SystemRoot||process.env.WINDIR||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');

// The native QEMU display is independent of guest networking and guest agents.
export async function openConsole(pid, platform=process.platform, run=promisify(execFile)) {
 if (!Number.isSafeInteger(pid) || pid < 1) throw Error('Invalid QEMU process identity');
 if(platform==='darwin'){
  await run('/usr/bin/osascript',['-e',`tell application "System Events" to set frontmost of first application process whose unix id is ${pid} to true`],{timeout:15000});
  return {accepted:true};
 }
 if (platform !== 'win32') throw Error('Use the native QEMU display window. Reopening a hidden window is currently supported on Windows only.');
 const script = `Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class VirtuFoldWindow {
 public delegate bool Visitor(IntPtr h, IntPtr p);
 [DllImport("user32.dll")] public static extern bool EnumWindows(Visitor v, IntPtr p);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
 [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int n);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
"@
$script:found = $false
for ($attempt = 0; $attempt -lt 30 -and !$script:found; $attempt++) {
[VirtuFoldWindow]::EnumWindows({ param($h,$p)
 [uint32]$owner = 0
 [void][VirtuFoldWindow]::GetWindowThreadProcessId($h,[ref]$owner)
 if ($owner -eq ${pid} -and [VirtuFoldWindow]::GetWindowTextLength($h) -gt 0) {
  [void][VirtuFoldWindow]::ShowWindowAsync($h,9)
  [void][VirtuFoldWindow]::SetForegroundWindow($h)
  $script:found = $true
 }
 return $true
},[IntPtr]::Zero) | Out-Null
if (!$script:found) { Start-Sleep -Milliseconds 100 }
}
if (!$script:found) { throw 'QEMU has no native display window. Check that the installed QEMU includes a graphical display backend.' }`;
 try {
  await run(windowsPowerShell(),['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,timeout:15000});
 } catch {
  throw Error('Could not show the QEMU display window. Verify that QEMU has a GTK or SDL display on this Windows desktop, then retry Open console.');
 }
 return {accepted:true};
}

export async function openRdp(port) {
 validateRdpPort(port);
 if(port===null)throw Error('Configure an enhanced session port first.');
 const client=rdpClientStatus();
 if(!client.available)throw Error(client.reason);
 const child=spawn(client.executable,['/v:127.0.0.1:'+port],{detached:true,windowsHide:false,stdio:'ignore'});
 await once(child,'spawn');
 child.unref();
 return {accepted:true};
}

export async function consoleDisplay(binary,run=promisify(execFile),platform=process.platform){
 if(platform==='darwin')return ['-display','none'];
 if(platform==='linux')return ['-display','none'];
 if(platform!=='win32')return [];
 const {stdout}=await run(binary,['-display','help'],{windowsHide:true,timeout:10000,maxBuffer:16384});
 const backend=['gtk','sdl'].find(name=>stdout.split(/\s+/).includes(name));
 if(!backend)throw Error('The installed QEMU needs a GTK or SDL display backend for firmware and installer consoles. Install a graphical QEMU build.');
 return ['-display',backend+',window-close=off'];
}

// Absolute guest coordinates keep native and browser pointers aligned without
// changing the guest's mouse acceleration or requiring a guest agent.
export async function consoleInput(binary,run=promisify(execFile)){
 const {stdout}=await run(binary,['-device','help'],{windowsHide:true,timeout:10000,maxBuffer:262144});
 for(const device of ['qemu-xhci','usb-tablet'])if(!stdout.includes('"'+device+'"'))throw Error('Browser console pointer input requires QEMU device '+device+'. Install the complete bundled QEMU runtime.');
 return ['-device','qemu-xhci,id=console_usb','-device','usb-tablet,bus=console_usb.0,id=console_pointer'];
}

// Older surviving supervisors do not implement the console control message.
// Match the VM UUID rather than activating a window by its editable title.
export async function openExistingConsole(id,run=promisify(execFile)){
 if(process.platform!=='win32'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id))throw Error('Restart this VM with the current VirtuFold version to enable console reopening.');
 const script=`$ErrorActionPreference = 'Stop'
$taskVmProcesses = @(Get-CimInstance Win32_Process -Filter "Name = 'qemu-system-x86_64.exe'" | Where-Object { $_.CommandLine -match '(?:^|\\s)-uuid\\s+"?${id}(?:"|\\s|$)' })
if ($taskVmProcesses.Count -ne 1) { throw 'Cannot identify exactly one QEMU process for this VM UUID' }
Write-Output $taskVmProcesses[0].ProcessId`;
 const {stdout}=await run(windowsPowerShell(),['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,timeout:15000});
 return openConsole(Number(stdout.trim()));
}

// Optional browser display. QEMU remains loopback-only and requires a per-launch
// password before accepting a client; the authenticated service owns transport.
export async function remoteConsoleCapability(binary,run=promisify(execFile),exists=existsSync){
 try{const {stdout}=await run(binary,['-help'],{windowsHide:true,timeout:10000,maxBuffer:262144});const available=/^\s*-vnc\s/m.test(stdout)&&(exists(path.join(path.dirname(binary),'share/keymaps/en-us'))||(process.platform==='linux'&&exists('/usr/share/qemu/keymaps/en-us')));return {available,reason:available?'Browser console available; other computers use an authenticated SSH tunnel.':'This QEMU build lacks VNC or its keyboard maps. Install the complete bundled graphical runtime to enable browser viewing.'};}
 catch{return {available:false,reason:'QEMU browser-display capability could not be checked. Native console access is separate.'};}
}
export async function initializeRemoteConsole(qmp){
 const info=await qmp.execute('query-vnc');
 if(!info.enabled||info.host!=='127.0.0.1'||info.family!=='ipv4'||info.auth!=='vnc'||!/^\d+$/.test(info.service))throw Error('Remote console must use password-authenticated loopback VNC.');
 const port=Number(info.service);if(port<1024||port>65535)throw Error('Invalid loopback console port');
 const password=randomBytes(6).toString('base64url');
 await qmp.execute('set_password',{protocol:'vnc',password});
 return {host:'127.0.0.1',port,password};
}

export function sshServerPrerequisite(platform=process.platform,env=process.env,exists=existsSync){
 if(platform==='win32')return exists(path.win32.join(env.SystemRoot||'C:\\Windows','System32','OpenSSH','sshd.exe'))
  ? 'OpenSSH Server files are present. Verify the sshd service is running and reachable using your host account before connecting remotely.'
  : 'OpenSSH Server is not installed on this host. Rerun the VirtuFold Windows installer and select Enable remote viewing to install/configure it with administrator approval.';
 if(platform==='darwin')return 'Enable Remote Login on this Mac and verify SSH access with your host account.';
 return 'Install and configure the host SSH server, then verify SSH access with your host account.';
}
