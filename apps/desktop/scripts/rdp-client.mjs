import {existsSync} from 'node:fs';
import path from 'node:path';
export function rdpClientStatus(platform=process.platform,env=process.env,exists=existsSync){
 if(platform==='linux'){
  const executable=['/usr/bin/xfreerdp3','/usr/bin/xfreerdp'].find(exists);
  return executable?{available:true,executable,reason:'FreeRDP is available; credentials stay in the RDP client.'}:{available:false,reason:'Install your distribution FreeRDP client (freerdp3-x11 or freerdp2-x11) for optional enhanced desktops. The browser console works without it.'};
 }
 if(platform==='darwin')return {available:false,reason:'Use the browser console, or connect a separately installed RDP client to the configured localhost forwarding port. Guest Remote Desktop must be enabled.'};
 if(platform!=='win32')return {available:false,reason:'No integrated RDP client for this host.'};
 const executable=path.win32.join(env.SystemRoot||env.WINDIR||'C:\\Windows','System32','mstsc.exe');
 return exists(executable)?{available:true,executable,reason:'Windows Remote Desktop Connection is installed.'}:{available:false,executable,reason:'Windows Remote Desktop Connection is missing. Rerun the VirtuFold Windows installer to install the Microsoft prerequisite (administrator approval and Internet access are required).'};
}
