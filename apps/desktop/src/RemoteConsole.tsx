import {GuestTextInput} from './GuestTextInput';
import {useEffect,useRef,useState} from 'react';
import RFB from '@novnc/novnc';
import {apiFetch,localCredential} from './local';
async function consoleRequest(id:string,operation:string,signal?:AbortSignal){
 const key=localCredential()||(await apiFetch('/api/session',{signal}).then(async response=>{if(!response.ok)throw Error('Open VirtuFold using the host desktop account.');return (await response.json()).token;}));
 const response=await apiFetch(`/api/console/${id}/${operation}`,{method:'POST',signal,headers:{'Content-Type':'application/json','X-VirtuFold-Key':key,'X-VirtuFold-Token':key},body:'{}'});
 const body=await response.json();if(!response.ok)throw Error(body.error||'Console request failed');return body;
}
export function RemoteConsole({id,active=true,reason}:{id:string;active?:boolean;reason?:string}){
 const screen=useRef<HTMLDivElement>(null),client=useRef<RFB|null>(null);
 const [attempt,setAttempt]=useState(0),[status,setStatus]=useState('Connecting...'),[error,setError]=useState('');
 useEffect(()=>{
  if(!active)return;
  const controller=new AbortController();let rfb:RFB|undefined;setStatus('Connecting...');setError('');
  void consoleRequest(id,'connect',controller.signal).then(body=>{
   if(controller.signal.aborted||!screen.current)return;
   const socket=new URL(body.socket,location.origin);socket.protocol=location.protocol==='https:'?'wss:':'ws:';
   rfb=new RFB(screen.current,socket.href,{shared:true,credentials:{password:body.password}});client.current=rfb;rfb.scaleViewport=true;rfb.resizeSession=false;
   rfb.addEventListener('connect',()=>{if(!controller.signal.aborted)setStatus('Connected');});
   rfb.addEventListener('disconnect',()=>{if(!controller.signal.aborted)setStatus('Disconnected');});
   rfb.addEventListener('securityfailure',()=>{if(!controller.signal.aborted)setError('Console authentication failed. Reconnect or ask the owner for a fresh viewing link.');});
  }).catch(error=>{if(!controller.signal.aborted){setStatus('Disconnected');setError(error instanceof Error?error.message:String(error));}});
  return()=>{controller.abort();rfb?.disconnect();client.current=null;screen.current?.replaceChildren();};
 },[id,active,attempt]);
 if(!active)return <p>{reason||'Start the VM before connecting. Older running VMs need a restart with the current VNC-enabled runtime for browser viewing.'}</p>;
 return <section className="browser-console" aria-label="VM browser console"><div className="command-bar"><span role="status">{status}</span><button onClick={()=>setAttempt(value=>value+1)}>Reconnect console</button><button disabled={status!=='Connected'} onClick={()=>{client.current?.sendKey(0xffe1,'ShiftLeft');client.current?.focus();}}>Wake display</button><button disabled={status!=='Connected'} onClick={()=>client.current?.sendCtrlAltDel()}>Send Ctrl+Alt+Del</button><button onClick={()=>{const request=screen.current?.requestFullscreen?.();if(request)void request.catch(()=>setError('Full screen is unavailable in this browser.'));else setError('Full screen is unavailable in this browser.');}}>Full screen</button></div>{error&&<p role="alert">{error}</p>}<div ref={screen} className="console-screen" tabIndex={0} aria-label="VM screen" onFocus={()=>client.current?.focus()}/><p>If the connected screen is black, choose Wake display to wake the guest monitor. If it stays black after a restart or display change, choose Reconnect console.</p><p>Click the screen to send keyboard and mouse input. Firmware, installation and login do not require guest networking. Clipboard synchronization and file sharing are not enabled.</p><GuestTextInput client={client} connected={status==='Connected'}/></section>;
}
export function RemoteAccess({id}:{id:string}){
 const [prerequisite,setPrerequisite]=useState('The host must have a configured SSH server.');
 const [link,setLink]=useState(''),[expires,setExpires]=useState(0),[port,setPort]=useState(()=>Number(location.port)||1422),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function access(operation:string){if(busy)return;setBusy(true);setError('');setNotice('');try{const body=await consoleRequest(id,operation);if(operation==='share'){setLink(body.url);setExpires(body.expires);setPort(body.port);setPrerequisite(body.sshPrerequisite??prerequisite);}else{setLink('');setNotice('Viewing links revoked and their active sessions disconnected.');}}catch(error){setError(error instanceof Error?error.message:String(error));}finally{setBusy(false);}}
 return <section className="remote-access"><h3>Connect from another computer</h3><p>{prerequisite}</p><p>Use an authenticated SSH tunnel to this host. VirtuFold and QEMU stay on loopback; no guest IP address or guest RDP server is needed.</p><ol><li>On Windows, select <strong>Enable remote viewing</strong> in the VirtuFold installer to install/configure OpenSSH Server with administrator approval. Setup allows the local subnet on Private/Domain networks. Use an existing Windows account password or authorized SSH key, not a Windows Hello PIN. Existing SSH policy is preserved. On macOS, enable Remote Login. On Linux, install and enable your host’s SSH server for your account. Keep VirtuFold running on the host.</li><li>On the other computer, run this with your host account and address:<pre>ssh -N -o ExitOnForwardFailure=yes -L {port}:127.0.0.1:{port} HOST_USER@HOST_ADDRESS</pre>Keep that command running. The local port must match the host service port and be free on the other computer.</li><li>Generate a viewing link, copy it to that computer and open it in its browser. The link expires after 15 minutes and grants console keyboard/mouse access to this VM only.</li></ol><div className="command-bar"><button disabled={busy} onClick={()=>void access('share')}>Generate viewing link</button><button disabled={busy} onClick={()=>void access('revoke')}>Revoke viewing links</button></div>{link&&<><label>Private viewing link<input type="password" readOnly value={link} aria-label="Private viewing link"/></label><button onClick={()=>void navigator.clipboard.writeText(link).then(()=>setNotice('Viewing link copied.')).catch(()=>setError('Clipboard is unavailable in this browser.'))}>Copy viewing link</button><p>Expires {new Date(expires).toLocaleTimeString()}. Treat the link as private. Revoke it when finished.</p></>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</section>;
}
export function ConsoleViewer({id}:{id:string}){return <main className="standalone-console"><h1>VirtuFold VM console</h1><RemoteConsole id={id}/></main>;}
