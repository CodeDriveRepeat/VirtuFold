import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';

const exec=promisify(execFile);
async function command(file,args){
 try{return (await exec(file,args,{timeout:5000,maxBuffer:65536,windowsHide:true})).stdout.trim();}
 catch{return '';}
}
export async function hostProtection(platform=process.platform,run=command){
 if(platform==='linux'){
  const units=[['firewalld','Firewalld'],['ufw','UFW'],['clamav-daemon','ClamAV scanning daemon'],['clamav-clamonacc','ClamAV on-access scanner'],['clamav-freshclam','ClamAV signature updater'],['mdatp','Microsoft Defender for Endpoint']];
  return Promise.all(units.map(async ([unit,label])=>{
   const output=await run('/usr/bin/systemctl',['show',unit+'.service','-p','LoadState','-p','ActiveState','-p','SubState']);
   const state=Object.fromEntries(output.split('\n').map(line=>line.split('=')));
   return {label,value:state.LoadState==='not-found'?'Service not found':state.LoadState==='loaded'&&state.ActiveState&&state.SubState?state.ActiveState+' ('+state.SubState+')':'Unknown'};
  }));
 }
 if(platform==='win32'){
  const shell=path.win32.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
  const query=`$r=[ordered]@{};try{$d=Get-MpComputerStatus -ErrorAction Stop;$r['Microsoft Defender real-time protection']=[string]$d.RealTimeProtectionEnabled}catch{};try{Get-NetFirewallProfile -PolicyStore ActiveStore -ErrorAction Stop|ForEach-Object{$r[('Windows Firewall '+$_.Name)]=[string]$_.Enabled}}catch{};$r|ConvertTo-Json -Compress`;
  const raw=await run(shell,['-NoProfile','-NonInteractive','-Command',query]);
  let state;try{state=JSON.parse(raw);}catch{state={};}
  return ['Microsoft Defender real-time protection',...['Domain','Private','Public'].map(p=>'Windows Firewall '+p)].map(label=>({label,value:({True:'Enabled',False:'Disabled'})[state[label]]||'Unknown'}));
 }
 return [{label:'Host protection',value:'Unknown on this host'}];
}
