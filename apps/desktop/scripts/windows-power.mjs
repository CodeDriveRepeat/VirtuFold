import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import path from 'node:path';

// Process-lifetime requests, not a power-plan change. Windows retains control
// of explicit user sleep, battery limits and organization policy.
const script=`$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
try {
Add-Type -TypeDefinition @"
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class VirtuFoldPower {
 enum RequestType : uint { SystemRequired=1, ExecutionRequired=3 }
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
 public struct ReasonContext {
  public UInt32 Version, Flags;
  [MarshalAs(UnmanagedType.LPWStr)] public string Reason;
  public IntPtr Reserved1, Reserved2;
 }
 [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr PowerCreateRequest(ref ReasonContext context);
 [DllImport("kernel32.dll", SetLastError=true)] static extern bool PowerSetRequest(IntPtr handle, RequestType type);
 [DllImport("kernel32.dll", SetLastError=true)] static extern bool PowerClearRequest(IntPtr handle, RequestType type);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
 public static IntPtr Acquire() {
  var context=new ReasonContext { Version=0, Flags=1, Reason="VirtuFold VM is running" };
  var handle=PowerCreateRequest(ref context);
  if(handle==IntPtr.Zero || handle==new IntPtr(-1)) throw new Win32Exception(Marshal.GetLastWin32Error());
  if(!PowerSetRequest(handle,RequestType.SystemRequired)) { var error=Marshal.GetLastWin32Error(); CloseHandle(handle); throw new Win32Exception(error); }
  if(!PowerSetRequest(handle,RequestType.ExecutionRequired)) { var error=Marshal.GetLastWin32Error(); PowerClearRequest(handle,RequestType.SystemRequired); CloseHandle(handle); throw new Win32Exception(error); }
  return handle;
 }
 public static void Release(IntPtr handle) { PowerClearRequest(handle,RequestType.ExecutionRequired); PowerClearRequest(handle,RequestType.SystemRequired); CloseHandle(handle); }
}
"@
$request=[VirtuFoldPower]::Acquire()
try { [Console]::Out.WriteLine('VF_POWER_READY'); [Console]::Out.Flush(); [void][Console]::In.ReadLine() }
finally { [VirtuFoldPower]::Release($request) }
} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }
`;

export async function holdWindowsPower({platform=process.platform,spawnProcess=spawn,timeoutMs=15000}={}){
 if(platform!=='win32')return {active:false,async close(){}};
 const executable=path.win32.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
 const child=spawnProcess(executable,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,PSModulePath:path.win32.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/Modules')}});
 const closed=once(child,'close');closed.catch(()=>{});
 const lines=createInterface({input:child.stdout});
 closed.finally(()=>lines.close()).catch(()=>{});
 let active=false,timer,diagnostic='';
 child.stdin.on('error',()=>{});child.stderr.on('data',data=>{diagnostic=(diagnostic+data).slice(-4000);});
 try{
  await new Promise((resolve,reject)=>{
   timer=setTimeout(()=>reject(Error('Windows power request timed out; inspect PowerShell and organization policy.')),timeoutMs);
   lines.on('line',line=>{if(line==='VF_POWER_READY'){active=true;resolve();}});
   child.once('error',()=>reject(Error('Windows power request helper could not start.')));
   child.once('close',()=>{if(!active)reject(Error('Windows VM power helper failed. '+diagnostic.trim()));active=false;});
  });
 }catch(error){if(child.exitCode===null&&child.signalCode===null)child.kill();await closed.catch(()=>{});throw error;}
 finally{clearTimeout(timer);}
 let released=false;
 return {get active(){return active;},async close(){
  if(released)return;released=true;child.stdin.end();
  let timeout;
  try{await Promise.race([closed.catch(()=>{}),new Promise(resolve=>{timeout=setTimeout(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill();resolve();},5000);})]);}
  finally{clearTimeout(timeout);await closed.catch(()=>{});}
 }};
}
