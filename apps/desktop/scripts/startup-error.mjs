// Installed shortcuts do not have a visible terminal. Keep startup failures
// actionable without invoking a shell or inserting error text into source code.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
const execute=promisify(execFile);
export async function reportStartupError(error,{platform=process.platform,env=process.env,args=process.argv.slice(2),run=execute,log=console.error}={}){
 const message=String(error?.message??error).slice(0,4000);
 log('VirtuFold could not start: '+message);
 if(env.CI||args.includes('--no-open')||args.includes('--quit'))return;
 const options={windowsHide:true,timeout:20000,maxBuffer:16384};
 try{
  if(platform==='win32'){
   const script="$ErrorActionPreference='Stop'; $shell=New-Object -ComObject WScript.Shell; [void]$shell.Popup($env:VIRTUFOLD_STARTUP_ERROR,15,'VirtuFold could not start',16)";
   const powershell=path.win32.join(env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
   await run(powershell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{...options,env:{...env,VIRTUFOLD_STARTUP_ERROR:message}});
  }else if(platform==='darwin'){
   const script='on run argv\n display dialog (item 1 of argv) with title "VirtuFold could not start" buttons {"OK"} default button "OK" with icon stop giving up after 15\nend run';
   await run('/usr/bin/osascript',['-e',script,'--',message],options);
  }else if(platform==='linux'&&(env.DISPLAY||env.WAYLAND_DISPLAY)){
   await run('/usr/bin/zenity',['--error','--no-markup','--title=VirtuFold could not start','--text='+message,'--timeout=15'],options);
  }
 }catch{log('A desktop error dialog was unavailable. The startup error above is unchanged.');}
}
