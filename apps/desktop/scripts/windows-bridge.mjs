import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
// Read-only GetIfStackTable relationships, not adapter names or presumed bindings.
// https://learn.microsoft.com/windows/win32/api/netioapi/nf-netioapi-getifstacktable
const script=String.raw`$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class VirtuFoldIfStack {
 public class Row { public uint higher; public uint lower; }
 [StructLayout(LayoutKind.Sequential)] struct NativeRow { public uint higher; public uint lower; }
 [StructLayout(LayoutKind.Sequential)] struct NativeTable { public uint count; public NativeRow first; }
 [DllImport("iphlpapi.dll")] static extern uint GetIfStackTable(out IntPtr table);
 [DllImport("iphlpapi.dll")] static extern void FreeMibTable(IntPtr table);
 public static Row[] Read() {
  IntPtr table; uint result=GetIfStackTable(out table);
  if(result!=0)throw new InvalidOperationException("GetIfStackTable returned "+result);
  try {
   int count=Marshal.ReadInt32(table); if(count<0||count>4096)throw new InvalidOperationException("Unexpected interface stack size");
   int start=Marshal.OffsetOf(typeof(NativeTable),"first").ToInt32(),stride=Marshal.SizeOf(typeof(NativeRow));
   var rows=new List<Row>(); for(int i=0;i<count;i++) { var row=(NativeRow)Marshal.PtrToStructure(IntPtr.Add(table,start+i*stride),typeof(NativeRow));rows.Add(new Row{higher=row.higher,lower=row.lower}); }
   return rows.ToArray();
  } finally { FreeMibTable(table); }
 }
}
"@
$adapters=@(Get-NetAdapter -IncludeHidden -ErrorAction Stop)
$bindings=@(Get-NetAdapterBinding -IncludeHidden -AllBindings -ErrorAction Stop | Where-Object { $_.ComponentID -eq 'ms_bridge' -and $_.Enabled })
$drivers=@(Get-CimInstance Win32_NetworkAdapter -ErrorAction Stop)
$rows=@($adapters | ForEach-Object {
 $adapter=$_; $driver=$drivers | Where-Object { $_.GUID -and $_.GUID.Trim('{}') -eq $adapter.InterfaceGuid.ToString().Trim('{}') } | Select-Object -First 1
 [pscustomobject]@{id=$adapter.InterfaceGuid.ToString().Trim('{}').ToLowerInvariant();name=$adapter.Name;index=[int]$adapter.ifIndex;status=$adapter.Status.ToString();hardware=[bool]$adapter.HardwareInterface;type=[int]$adapter.InterfaceType;medium=[int]$adapter.NdisPhysicalMedium;version=$adapter.DriverVersion;service=$driver.ServiceName;bridgeBinding=[bool]($bindings | Where-Object Name -eq $adapter.Name)}
})
@{adapters=$rows;stack=@([VirtuFoldIfStack]::Read())}|ConvertTo-Json -Depth 6 -Compress`;
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const isTap=adapter=>!adapter.hardware&&adapter.type===53&&/^tap[\w-]*$/i.test(adapter.service??'')&&Number.parseInt(adapter.version,10)>=9;
export function bridgeCandidates(snapshot){
 if(!Array.isArray(snapshot.adapters)||!Array.isArray(snapshot.stack))throw Error('Invalid Windows interface stack response');
 if(snapshot.stack.some(row=>!Number.isInteger(row.higher)||!Number.isInteger(row.lower)||row.higher<0||row.lower<0))throw Error('Invalid Windows interface stack relationship');
 const adapters=snapshot.adapters;
 if(adapters.some(adapter=>!uuid.test(adapter.id)||!Number.isInteger(adapter.index)||typeof adapter.name!=='string'))throw Error('Invalid Windows adapter identity');
 const descendants=index=>{
  const found=new Set(),colors=new Map(),pending=[{index,exit:false}];
  while(pending.length){
   const current=pending.pop();if(current.exit){colors.set(current.index,2);continue;}
   if(colors.get(current.index)===2)continue;if(colors.get(current.index)===1)throw Error('Cyclic Windows interface stack cannot qualify a bridge');
   colors.set(current.index,1);pending.push({index:current.index,exit:true});
   for(const edge of snapshot.stack)if(edge.higher===current.index&&edge.lower>0){found.add(edge.lower);pending.push({index:edge.lower,exit:false});}
  }
  return found;
 };
 const bridges=adapters.filter(adapter=>adapter.bridgeBinding&&!adapter.hardware&&!isTap(adapter));
 return adapters.filter(isTap).map(adapter=>{
  let reason='Windows did not expose a verified bridge path from this TAP adapter to an active Ethernet uplink.';
  let bridge,uplinks=[];
  for(const candidate of bridges){
   const members=descendants(candidate.index);if(!members.has(adapter.index))continue;
   const physical=adapters.filter(item=>members.has(item.index)&&item.hardware&&item.type===6&&![1,9].includes(item.medium)&&item.status==='Up');
   if(physical.length&&candidate.status==='Up'){bridge=candidate;uplinks=physical.map(item=>item.name);break;}
  }
  const nameSupported=/^[\x20-\x7e]{1,128}$/.test(adapter.name),enabled=!['Disabled','Not Present'].includes(adapter.status);
  if(!nameSupported)reason='This QEMU Windows TAP backend requires an ASCII adapter name of at most 128 characters. Rename the dedicated TAP adapter outside VirtuFold.';
  else if(!enabled)reason='Enable the dedicated TAP adapter outside VirtuFold before connecting it.';
  else if(bridge)reason='Prepared Windows bridge with active Ethernet uplink detected. TAP device permissions are checked when its gateway starts.';
  return {id:adapter.id,name:adapter.name,available:Boolean(bridge&&nameSupported&&enabled),reason,bridge:bridge?.name,uplinks};
 });
}
export async function windowsBridgeStatus(binary,{platform=process.platform,run=promisify(execFile)}={}){
 const help='Install a dedicated TAP-Windows v9-compatible adapter, then configure a Windows Network Bridge between that adapter and an active Ethernet uplink outside VirtuFold. Administrator rights are needed for that host setup; run VirtuFold as your normal user. Wi-Fi-only bridge paths are not supported by this backend.';
 if(platform!=='win32')return {available:false,adapters:[],reason:'The prepared TAP bridge backend currently requires Windows. Other direct hosts need a platform-specific bridge integration.'};
 try{
  const {stdout:backends}=await run(binary,['-netdev','help'],{windowsHide:true,timeout:10000,maxBuffer:16384});
  if(!['tap','hubport','socket'].every(name=>backends.split(/\s+/).includes(name)))throw Error('Selected QEMU does not include the TAP, hubport and socket backends required for prepared Windows bridging.');
  const powershell=path.win32.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
  const {stdout}=await run(powershell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,timeout:20000,maxBuffer:1024*1024});
  const adapters=bridgeCandidates(JSON.parse(stdout.replace(/^\uFEFF/,''))),available=adapters.some(adapter=>adapter.available);
  return {available,adapters,reason:available?'Prepared TAP bridges are available. VMs join the external LAN and use its DHCP or static addressing; VirtuFold does not apply a VNet CIDR or run DHCP on that LAN.':help+(adapters.length?' '+adapters.map(adapter=>adapter.name+': '+adapter.reason).join(' '):' No compatible TAP adapter was detected.')};
 }catch(error){return {available:false,adapters:[],reason:'Cannot validate prepared Windows bridging: '+String(error.stderr||error.message).trim().slice(0,1200)+' '+help};}
}
const cached=new Map();
export function cachedWindowsBridgeStatus(binary){
 const previous=cached.get(binary);if(previous&&previous.expires>Date.now())return previous.promise;
 const promise=windowsBridgeStatus(binary);cached.set(binary,{promise,expires:Date.now()+20000});return promise;
}
