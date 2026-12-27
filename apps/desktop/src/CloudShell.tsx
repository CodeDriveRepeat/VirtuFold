import {useEffect,useRef,useState} from 'react';
import {IacPanel,iacRequest} from './IacPanel';
import {Terminal} from '@xterm/xterm';
import {FitAddon} from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import {apiFetch,localCredential} from './local';
export function CloudShell({close,refresh,backend,automatedGuests}:{backend:string;automatedGuests:boolean;close:()=>void;refresh:()=>void}){
 const heading=useRef<HTMLHeadingElement>(null),screen=useRef<HTMLDivElement>(null),socket=useRef<WebSocket|null>(null),terminal=useRef<Terminal|null>(null);
 const [sample,setSample]=useState(''),[workspace,setWorkspace]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[connected,setConnected]=useState(false),[collapsed,setCollapsed]=useState(false);
 const [publicKey,setPublicKey]=useState(''),[isoPath,setIsoPath]=useState(''),[accelerator,setAccelerator]=useState('tcg');
 const workspaceId=useRef<string|null>(sessionStorage.getItem('virtufold-iac-workspace'));
 const [workspaces,setWorkspaces]=useState<{id:string;name:string}[]>([]),[selected,setSelected]=useState(workspaceId.current??'');
 useEffect(()=>{void iacRequest('workspaces').then(data=>setWorkspaces(Array.isArray(data.workspaces)?data.workspaces:[])).catch(()=>{});},[workspace]);
 const active=useRef(true),refreshRef=useRef(refresh);refreshRef.current=refresh;
 const update=()=>{refreshRef.current();window.dispatchEvent(new Event('virtufold:resources-changed'));};
 useEffect(()=>{active.current=true;heading.current?.focus();return()=>{active.current=false;socket.current?.close();terminal.current?.dispose();};},[]);
 useEffect(()=>{const warn=(event:BeforeUnloadEvent)=>{if(connected||busy)event.preventDefault();};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[connected,busy]);
 useEffect(()=>{if(!connected)return;const timer=setInterval(update,10000);return()=>clearInterval(timer);},[connected]);
 async function start(withTerminal=true){
  setBusy(true);setError('');setNotice('');
  try{
   const response=await apiFetch('/api/session');if(!response.ok)throw Error('Reopen VirtuFold from its application shortcut.');const {token}=await response.json();
   const result=await apiFetch('/api/shell/open',{method:'POST',headers:{'Content-Type':'application/json','X-VirtuFold-Key':localCredential()||token,'X-VirtuFold-Token':token},body:JSON.stringify({...(!withTerminal?{terminal:false}:{}),...(workspaceId.current!==null?{workspace:workspaceId.current}:sample?{sample,...(sample==='two-vm-lab'?{variables:{accelerator,...(publicKey?{ssh_public_key:publicKey.trim()}:{})}}:['network-vm','vm-with-devices'].includes(sample)?{variables:{accelerator,...(isoPath?{iso_path:isoPath}:{})}}:{})}:{})})});const body=await result.json();if(!result.ok)throw Error(body.error);if(!active.current||!screen.current)return;
   setSample('');workspaceId.current=body.workspaceId;sessionStorage.setItem('virtufold-iac-workspace',body.workspaceId);setSelected(body.workspaceId);setWorkspace(body.workspace);setNotice([body.image?body.image.name+' ('+body.image.build+') is pinned in this workspace. Apply downloads and verifies the OS image.':'',!body.tofuAvailable?'OpenTofu could not start. Reinstall VirtuFold to restore the bundled tools.':'',!body.providerAvailable?'Provider is not built. Run npm run build:provider from the desktop source directory.':''].filter(Boolean).join(' '));
   if(!withTerminal){setBusy(false);return;}
   const nonce=document.querySelector<HTMLMetaElement>('meta[name=virtufold-style-nonce]')?.content;
   terminal.current?.dispose();const term=new Terminal({disableStdin:true,cursorBlink:true,scrollback:2000,fontSize:14,theme:{background:'#101820',foreground:'#e8edf2'}}),fit=new FitAddon();terminal.current=term;term.loadAddon(fit);
   // xterm creates styles synchronously in open(); attach the page nonce without allowing arbitrary inline styles.
   const createElement=document.createElement;
   document.createElement=((tag:string,options?:ElementCreationOptions)=>{const element=createElement.call(document,tag,options);if(tag==='style'&&nonce)element.setAttribute('nonce',nonce);return element;}) as Document['createElement'];
   try{screen.current.hidden=false;term.open(screen.current);}finally{document.createElement=createElement;}
   fit.fit();
   const url=new URL(body.socket,location.origin);url.protocol=location.protocol==='https:'?'wss:':'ws:';const ws=new WebSocket(url);socket.current=ws;
   const resize=()=>{if(screen.current?.offsetWidth){fit.fit();if(ws.readyState===1)ws.send(JSON.stringify({type:'resize',cols:Math.min(400,Math.max(20,term.cols)),rows:Math.min(200,Math.max(5,term.rows))}));}};
   const observer=new ResizeObserver(resize);observer.observe(screen.current);
   ws.onopen=()=>{if(!active.current){ws.close();return;}setConnected(true);setBusy(false);term.options.disableStdin=false;resize();term.focus();};ws.onmessage=event=>term.write(String(event.data));
   const input=term.onData(data=>{if(ws.readyState===1)ws.send(JSON.stringify({type:'input',data}));});
   ws.onerror=()=>{if(active.current)setError('Terminal connection failed. Reopen VirtuFold and retry.');};
   ws.onclose=()=>{observer.disconnect();input.dispose();if(active.current){setConnected(false);setBusy(false);update();term.writeln('\r\n[Terminal disconnected. Check OpenTofu state and the portal before retrying an interrupted apply.]');}};
  }catch(e){if(active.current){setError(e instanceof Error?e.message:String(e));setBusy(false);}}
 }
 function leave(){if((connected||busy)&&!confirm('Close this host terminal? Running commands may be interrupted. Check the plan and state before retrying an apply.'))return;close();update();document.getElementById('open-cloud-shell')?.focus();}
 return <section className={'cloud-shell'+(collapsed?' collapsed':'')} id="local-terminal" aria-label="Terminal">
  <header><h2 ref={heading} id="local-terminal-title" tabIndex={-1}>Terminal <small>VM automation · OpenTofu · {backend}</small></h2><div className="command-bar"><button onClick={update}>Refresh resources</button><button aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}>{collapsed?'Expand terminal':'Collapse terminal'}</button><button onClick={leave}>Close terminal</button></div></header>
  <div hidden={collapsed}>
   <p>Automate VMs and their networks and disks with the bundled VirtuFold provider. Runs as your desktop account with access to your host files and programs. Review scripts before running them. Closing the terminal can interrupt manually entered commands. Managed OpenTofu operations below continue; workspaces and state stay on disk.</p>
   {!connected&&<div className="command-bar"><label>Sample configuration<select value={sample} onChange={e=>{setSample(e.target.value);setWorkspace('');workspaceId.current=null;sessionStorage.removeItem('virtufold-iac-workspace');}} disabled={busy}><option value="">Existing workspace</option><option value="network-only">VNet and NAT subnet</option><option value="vm-with-devices" disabled={!automatedGuests}>VM with independent disk and NIC (direct QEMU)</option><option value="network-vm">VNet, subnet and BIOS VM</option><option value="two-vm-lab" disabled={!automatedGuests}>Two VMs: OS setup and checks (direct QEMU)</option></select></label>{sample==='two-vm-lab'&&<label>Administrator SSH public key<input value={publicKey} onChange={e=>setPublicKey(e.target.value)} placeholder="ssh-ed25519 …" autoComplete="off"/></label>}{['network-vm','vm-with-devices'].includes(sample)&&<label>Host ISO path<input value={isoPath} onChange={e=>setIsoPath(e.target.value)} placeholder="/path/to/linux.iso"/></label>}{['two-vm-lab','network-vm','vm-with-devices'].includes(sample)&&<label>Accelerator<select value={accelerator} onChange={e=>setAccelerator(e.target.value)}><option value="tcg">Software (TCG)</option><option value="kvm">Linux KVM</option><option value="hvf">Intel Mac HVF</option><option value="whpx">Windows WHPX</option></select></label>}{!sample&&<label>Workspace<select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);workspaceId.current=e.target.value;setWorkspace('');}}><option value="">Default workspace</option>{workspaces.filter(item=>item.id).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}<button disabled={busy} onClick={()=>void start(false)}>Open workspace</button><button className="primary" disabled={busy} onClick={()=>void start()}>{busy?(sample==='two-vm-lab'?'Preparing Ubuntu LTS…':'Opening…'):terminal.current?'Reconnect terminal':'Start terminal'}</button></div>}
   <p>Try <code>tofu init</code>, <code>tofu validate</code>, <code>tofu plan -out=lab.plan</code>, then <code>tofu apply lab.plan</code>. Samples and a README.md walkthrough are copied into a new folder; existing files are retained.</p>
   {connected&&<p role="status">Connected to the local host shell.</p>}
   {workspace&&<p className="shell-workspace">Workspace: <code>{workspace}</code></p>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
   {workspace&&workspaceId.current!==null&&<IacPanel workspace={workspaceId.current} refresh={update}/>}
   <div ref={screen} className="shell-screen" hidden={!terminal.current} aria-label="Host terminal"/>
  </div>
 </section>;
}
