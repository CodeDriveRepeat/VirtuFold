import {access,open} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
const execute=promisify(execFile);

export async function readableIso(file){
 if(typeof file!=='string'||!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.iso')throw Error('Choose an absolute path to an ISO file on the service host.');
 const handle=await open(file,'r');
 try{const info=await handle.stat(),signature=Buffer.alloc(5);if(!info.isFile())throw Error('Choose a readable ISO file.');await handle.read(signature,0,5,32769);if(signature.toString()!=='CD001')throw Error('Expected ISO 9660 media.');return {file,name:path.basename(file),size:info.size};}
 finally{await handle.close();}
}
export class IsoChooser {
 #files=new Map();#busy=false;
 constructor({platform=process.platform,env=process.env,run=execute,exists=async file=>{try{await access(file);return true;}catch{return false;}}}={}){Object.assign(this,{platform,env,run,exists});}
 async dependency(){
  if(this.platform==='win32'){const command=path.join(this.env.SystemRoot||'C:/Windows','System32/WindowsPowerShell/v1.0/powershell.exe');const available=await this.exists(command);return {available,command,reason:available?'Uses the Windows file dialog as your ordinary desktop user.':'Browse requires system Windows PowerShell and Windows Forms on the service host. Use an absolute ISO path, a reusable ISO, or Download.'};}
  if(this.platform==='darwin')return {available:await this.exists('/usr/bin/osascript'),command:'/usr/bin/osascript',reason:'Uses the macOS file chooser in your desktop session.'};
  const available=Boolean(this.env.DISPLAY||this.env.WAYLAND_DISPLAY)&&await this.exists('/usr/bin/zenity');
  return {available,command:'/usr/bin/zenity',reason:available?'Uses the local desktop file chooser.':'Browse needs zenity and a graphical desktop session on the service host. Install zenity or use an absolute path, a reusable ISO, or Download.'};
 }
 async snapshot(){const {available,reason}=await this.dependency();return {browse:{available,reason},files:[...this.#files.values()]};}
 async remember(file){const entry=await readableIso(file);this.#files.set(entry.file,entry);return entry;}
 async browse(){
  if(this.#busy)throw Error('An ISO dialog is already open on the service host.');
  const dependency=await this.dependency();if(!dependency.available)throw Error(dependency.reason);
  this.#busy=true;
  try{
   let args;
   if(this.platform==='win32'){
    const script="Add-Type -AssemblyName System.Windows.Forms; $dialog=New-Object System.Windows.Forms.OpenFileDialog; $dialog.Filter='Installer ISO (*.iso)|*.iso'; $dialog.Title='Choose a VirtuFold installer ISO'; $dialog.InitialDirectory=[IO.Path]::Combine($env:USERPROFILE,'Downloads'); try { if($dialog.ShowDialog() -eq 'OK'){[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);[Console]::Write($dialog.FileName)} } finally {$dialog.Dispose()}";
    args=['-NoProfile','-STA','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')];
   }else if(this.platform==='darwin')args=['-e','try','-e','POSIX path of (choose file with prompt "Choose a VirtuFold installer ISO" of type {"iso"})','-e','on error number -128','-e','return ""','-e','end try'];
   else args=['--file-selection','--title=Choose a VirtuFold installer ISO','--file-filter=Installer ISO | *.iso'];
   let stdout;
   try{({stdout}=await this.run(dependency.command,args,{windowsHide:true,timeout:120000,maxBuffer:32768,encoding:'utf8'}));}
   catch(error){if(this.platform==='linux'&&error.code===1)return {file:null};throw Error('The host ISO dialog failed or timed out. '+error.message);}
   const file=stdout.trim();return file?await this.remember(file):{file:null};
  }finally{this.#busy=false;}
 }
}
