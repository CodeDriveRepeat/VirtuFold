import {AutomatedVmCreate} from './AutomatedVmCreate';
import {VmDiagnostics} from './VmDiagnostics';
import {VmLifecycleActions} from './VmLifecycleActions';
import {VmSchedules} from './VmSchedules';
import {VmExport} from './VmExport';
import {VmImport} from './VmImport';
import {VmSnapshots} from './VmSnapshots';
import {VmBackups} from './VmBackups';
import {RemoteConsole,RemoteAccess} from './RemoteConsole';
import {VmBladeMenu} from './VmBladeMenu';
import {Play,Power,RotateCcw,Trash2,Monitor,Disc3} from 'lucide-react';
import {ResourcePage,Essentials} from './ResourcePage';
import {CreateHardware,initialHardware} from './CreateHardware';
import {IsoChooser} from './IsoChooser';
import {CpuMemoryEditor, HardwareEditor, type Hardware} from "./HardwareEditor";
import {apiFetch} from "./local";
import { useCallback, useEffect, useRef, useState } from "react";
import type {Capabilities} from "./Host";

type Machine = {
  remoteConsoleAvailable?: boolean;
  consolePointerConfigured?: boolean;
  managed?: boolean;
  networks?: string[];
  id: string;
  name: string;
  state: string;
  media: boolean;
  disk: string;
  cpu: number;
  ram: number;
  size?:number;
  provisioning?:unknown;
  hardware?: Hardware;
  ownedDisks?: {id:string;size:number}[];
  rdpPort?: number | null;
  guestProfile?: string;
  firmwareConfig?: {version:number;mode:string;transport:string};
  error?: string;
  recoverableRemoval?: boolean;
};
const endpoint = "/api/persistent-vms";

export function PersistentVMs({
  capabilities, networks, accelerators = [], firmware, isoExample, rdpClient, guestRequirements,nativeTpm,selectedIso,hostMachines=[],images=[],
  refresh,initialView,workflowBusy,workflowDirty,automationNetworks=[],
}: {
  initialView?:string;workflowBusy?:(busy:boolean)=>void;workflowDirty?:(dirty:boolean)=>void;
  automationNetworks?:{id:string;name:string;cidr?:string;mode?:string;managed?:boolean}[];
  capabilities:Capabilities; networks: {id:string;name:string}[];
  accelerators?: {id:string;available:boolean;reason:string}[];
  firmware?: {available:boolean;reason:string};
  isoExample?: string;
  selectedIso?: string;
  rdpClient?: {available:boolean;reason:string};
  nativeTpm?: {available:boolean;reason:string};
  guestRequirements?: {windows11:{available:boolean;reason:string;secureBoot?:boolean;accelerators?:string[];controller?:string}};
  hostMachines?: {id:string;name:string;managed:boolean;cpu:number;ram:number;state:string;networks:string[]}[];
  images?: {name:string;file:string}[];
  refresh: () => void;
}) {
  const [iso,setIso]=useState(selectedIso??''),[mediaIso,setMediaIso]=useState('');
  const [view,setView]=useState(selectedIso?'create':initialView??'list');
  const [selected,setSelected]=useState('');
  const [section,setSection]=useState('Overview');
  const [query,setQuery]=useState(''),[filter,setFilter]=useState('');
  const [step,setStep]=useState('Basics');
  const createForm=useRef<HTMLFormElement>(null);
  function goStep(name:string){if(name==='Review + create'&&createForm.current)setReview(Object.fromEntries([...new FormData(createForm.current)].map(([k,v])=>[k,String(v)])));setStep(name);}
  const [createGeneration,setCreateGeneration]=useState(0);
  const [dirty,setDirty]=useState(false);
  const [review,setReview]=useState<Record<string,string>>({});
  const [hardware,setHardware]=useState<Hardware>(initialHardware('linux-bios'));
  const [foreignObservation,setForeignObservation]=useState<{source:typeof hostMachines;rows:Machine[]}|null>(null);
  const steps=['Basics','Firmware','Disks','Networking','Hardware','Installation','Console','Review + create'];
  const [guestProfile,setGuestProfile] = useState("linux-bios");
  const [accelerator, setAccelerator] = useState("");
  const acceleratorAllowed = accelerators.some(a=>a.id===accelerator && a.available&&(guestProfile!=='windows11'||(guestRequirements?.windows11.accelerators??[]).includes(a.id)));
  const [machines, setMachines] = useState<Machine[]>([]);
  const [pending, setPending] = useState<string[]>([]);
  const creating = pending.includes("create");
  const [error, setError] = useState("");
  const [importNotice,setImportNotice]=useState('');
  const [backupBusy,setBackupBusy]=useState(false);
  const backupBusyChanged=useCallback((busy:boolean)=>{setBackupBusy(busy);workflowBusy?.(busy);},[workflowBusy]);

  const active = useRef(new Map<string,AbortController>());
  const reads = useRef(0);
  const [notices, setNotices] = useState<Record<string,string>>({});

  async function run(action = "", data = {}, install = false, foreign = false) {
    const [, id, operation] = action.split("/");
    const key=id||action||"refresh";
    if(active.current.has(key))return;
    const controller = new AbortController();
    active.current.set(key,controller);
    const signal = controller.signal;
    setPending(previous=>[...previous,key]);
    const setNotice=(message:string)=>setNotices(previous=>({...previous,[key]:message}));
    setError("");
    setNotice("");
    const getRows = async (): Promise<Machine[]> => {
      const read=++reads.current;
      const response = await apiFetch(foreign?"/api/host/inventory":endpoint, {signal});
      if (!response.headers.get("content-type")?.includes("application/json"))
        throw Error("Launch the local VirtuFold service with npm start.");
      const body = await response.json();
      const rows=foreign?body.machines:body;
      if (!response.ok) throw Error(body.error);
      if (!Array.isArray(rows)) throw Error("Invalid VM inventory. Refresh VMs to retry.");
      if (!signal.aborted && read===reads.current) {if(foreign)setForeignObservation({source:hostMachines,rows:rows.filter((row:Machine)=>row.managed===false)});else setMachines(rows);}
      return rows;
    };
    const waitForState=async(id:string,target:string)=>{
      let rows=await getRows();
        for (let attempt = 0; attempt < 15; attempt++) {
          const vm = rows.find(row => row.id === id);
          if (!vm) throw Error("VM disappeared from inventory. Refresh VMs and check the host.");
          if (vm.error || !["running", "shut off", "starting", "shutdown", "shutting down"].includes(vm.state))
            throw Error(vm.error || "VM state is unknown. Refresh VMs and check the host before acting.");
          if (vm.state === target) break;
          if (attempt === 14) throw Error("The guest has not reached the requested state. Refresh VMs to check progress; do not assume it stopped.");
          setNotice("Waiting for guest state…");
          await new Promise<void>((resolve, reject) => {
            const cancel = () => {clearTimeout(timer); reject(new DOMException("Cancelled", "AbortError"));};
            const timer = setTimeout(() => {signal.removeEventListener("abort", cancel); resolve();}, 1000);
            signal.addEventListener("abort", cancel, {once:true});
            if (signal.aborted) cancel();
          });
          rows = await getRows();
        }
    };
    let sessionToken="",createdId="";
    try {
      if (action) {
        const session = await apiFetch("/api/session", {signal});
        const {token, error: sessionError} = await session.json();
        sessionToken=token;
        if (!session.ok) throw Error(sessionError || "Could not open local session");
        const response = await apiFetch((foreign?"/api/vms":endpoint) + (action === "create" ? "" : action), {
          method: "POST", signal,
          headers: {"X-VirtuFold-Token": token, "Content-Type": "application/json"},
          body: JSON.stringify(data),
        });
        const result = await response.json();
        if (!response.ok) throw Error(result.error);
        if(action==='create'&&result.id){createdId=result.id;setView(result.id);setSelected(result.id);setSection('Overview');setDirty(false);await getRows();}
        if (action === "create" && install) {
          if (!result.id) throw Error("Creation did not return a VM identity. Refresh VMs before retrying creation.");
          const start = await apiFetch(endpoint + "/" + result.id + "/start", {
            method:"POST", signal, headers:{"X-VirtuFold-Token":token,"Content-Type":"application/json"}, body:"{}",
          });
          if (!start.ok) throw Error("VM created and preserved, but startup failed: " + (await start.json()).error + ". Refresh VMs and retry Start VM.");
          await waitForState(result.id,"running");
          if(capabilities.consoleMode==='browser'){setSection('Connect');}else{
          const consoleResponse = await apiFetch(endpoint + "/" + result.id + "/console", {
            method:"POST", signal, headers:{"X-VirtuFold-Token":token,"Content-Type":"application/json"}, body:"{}",
          });
          if (!consoleResponse.ok) throw Error("VM created and started. Console: " + (await consoleResponse.json()).error);}
        }
      }
      let rows = await getRows();
      if(operation==='remove'&&!rows.some(row=>row.id===id))setView('list');
      const target = operation === "start" ? "running" : operation === "shutdown" ? "shut off" : null;
      if(target)await waitForState(id,target);
      if(operation==='start'&&install&&capabilities.consoleMode==='browser'){setView(id);setSection('Connect');}
      if(operation==='start'&&install&&capabilities.consoleMode!=='browser'&&capabilities.operations.vm.includes('console')){
        const consoleResponse=await apiFetch(endpoint+'/'+id+'/console',{method:'POST',signal,headers:{'X-VirtuFold-Token':sessionToken,'Content-Type':'application/json'},body:'{}'});
        if(!consoleResponse.ok)throw Error('VM is running, but its console could not open: '+(await consoleResponse.json()).error+'. Retry Open console.');
      }
      if (operation === "reboot") setNotice((capabilities.reboot==="hard-reset"?"Reset":"Reboot")+" request accepted. Running state does not confirm guest boot completion; check its console.");
      else setNotice("");
      if (action && !signal.aborted) refresh();
    } catch (e) {
      if (!signal.aborted) {setError((createdId?'VM created and preserved. Refresh VMs and continue setup from this VM. ':'')+String(e)); setNotice("");if(action==='create')await getRows().catch(()=>{});}
    } finally {
      active.current.delete(key);
      if (!signal.aborted) setPending(previous=>previous.filter(item=>item!==key));
    }
  }

  useEffect(() => {
    void run();
    return () => {for(const controller of active.current.values())controller.abort();};
  }, []);
  const all:Machine[]=[...machines.map(vm=>({...vm,managed:true})),...hostMachines.filter(vm=>!machines.some(m=>m.id===vm.id)).map(vm=>({...vm,media:false,disk:'',...((foreignObservation?.source===hostMachines?foreignObservation.rows.find(row=>row.id===vm.id):undefined)??{})}))];
  useEffect(()=>{const update=()=>{void run();};window.addEventListener('virtufold:resources-changed',update);return()=>window.removeEventListener('virtufold:resources-changed',update);},[]);
  const current=all.find(vm=>vm.id===view),chosen=all.find(vm=>vm.id===selected);
  const visible=all.filter(vm=>(!filter||vm.state===filter)&&[vm.name,vm.state,vm.managed?'Managed by VirtuFold':'Not managed by VirtuFold',vm.guestProfile??'',...(vm.networks??vm.hardware?.nics.map(n=>n.network)??[])].join(' ').toLowerCase().includes(query.toLowerCase()));
  function open(id:string){if(backupBusy)return;setView(id);setSection('Overview');}
  function act(vm:Machine,action:string){
    if(backupBusy)return;
    if(action==='console'&&capabilities.consoleMode==='browser'){setView(vm.id);setSelected(vm.id);setSection('Connect');return;}
    if(action==='remove'&&!window.confirm(`Permanently delete ${vm.name}, all owned disks, snapshots, the installer copy and private firmware/TPM state? Original ISOs and independent disks remain. Save TPM recovery information first; retained encrypted data disks may depend on it.`))return;
    if(action==='reboot'&&capabilities.reboot==='hard-reset'&&!window.confirm('Reset this VM immediately? Unsaved work will be lost.'))return;
    void run('/'+vm.id+'/'+action,{},action==='start'&&vm.media,vm.managed===false);
  }
  function command(vm:Machine|undefined,action:string,label:string){
    const Icon=({start:Play,shutdown:Power,reboot:RotateCcw,remove:Trash2,console:Monitor,eject:Disc3,mount:Disc3} as Record<string,typeof Play>)[action]??Monitor;
    const unsafe=backupBusy||!vm||pending.includes('refresh')||Boolean(vm.error)||!['running','shut off'].includes(vm.state);
    const stateAllowed=vm&&(action==='start'?vm.state==='shut off':['remove','mount','eject','configure'].includes(action)?vm.state==='shut off':vm.state==='running');
    const foreignAllowed=vm?.managed!==false||['start','shutdown','console'].includes(action);
    return <button className="blade-command" title={!foreignAllowed?'VirtuFold does not own this resource':!stateAllowed?'Requires the appropriate running or shut-off state':label} disabled={unsafe||!stateAllowed||!foreignAllowed||pending.includes(vm?.id??'')||!capabilities.operations.vm.includes(action)||(action==='rdp'&&rdpClient?.available===false)} onClick={()=>vm&&act(vm,action)}><Icon aria-hidden="true" size={15}/>{label}</button>;
  }
  function cancelCreate(){
    if(creating){setView('list');return;}
    if(dirty&&!confirm('Discard the unsaved create form? No VM will be created by cancelling.'))return;
    setDirty(false);setReview({});setGuestProfile('linux-bios');setHardware(initialHardware('linux-bios'));setIso('');setAccelerator('');setStep('Basics');setCreateGeneration(previous=>previous+1);setView('list');
  }
  const back=()=>{if(backupBusy)return;if(view==='create')cancelCreate();else setView('list');};
  return <section className="host-resources persistent">
    {importNotice&&<p className="portal-notice success-notice" role="status">{importNotice}</p>}
    {view==='list'&&<>
      <div className="page-heading"><div><span className="eyebrow">COMPUTE</span><h1>Virtual machines</h1><p>Manage compute, connections and recovery points.</p></div><span className="resource-count">{all.length} {all.length===1?'resource':'resources'}</span></div><details className="portal-help"><summary>Host prerequisites</summary><p>{guestRequirements?.windows11.reason}</p><p>{firmware?.reason}</p><p>{rdpClient?.reason}</p></details>
      <div className="command-bar" aria-label="VM inventory commands"><button className="primary" disabled={!capabilities.operations.vm.includes('create')} onClick={()=>setView('create')}>Create</button>{capabilities.operations.vm.includes('create-cloud')&&<button disabled={backupBusy} onClick={()=>setView('automated')}>Automated Ubuntu VM</button>}{capabilities.operations.vm.includes('import')&&<button onClick={()=>setView('import')}>Import</button>}{capabilities.operations.vm.includes('backup-restore')&&<button disabled={backupBusy} onClick={()=>setView('restore')}>Restore backup</button>}<button onClick={()=>{void run();refresh();}}>Refresh VMs</button>{command(chosen,'start','Start')}{command(chosen,'shutdown','Shut down')}{command(chosen,'reboot',capabilities.reboot==='hard-reset'?'Reset VM':'Reboot VM')}{command(chosen,'remove','Delete')}</div>
      <div className="resource-toolbar"><label>Filter for any field<input aria-label="Search machines" value={query} onChange={e=>{setQuery(e.target.value);setSelected('');}} placeholder="Filter for any field..."/></label><label>State<select aria-label="Filter by state" value={filter} onChange={e=>{setFilter(e.target.value);setSelected('');}}><option value="">All states</option>{[...new Set(all.map(vm=>vm.state))].map(state=><option key={state}>{state}</option>)}</select></label></div>
      <div className="resource-table-wrap"><table className="resource-table"><thead><tr>{['Select','Name','Status','Ownership','Guest profile','Size','Network','Media'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{visible.map(vm=><tr key={vm.id} aria-selected={selected===vm.id} onDoubleClick={()=>{if(vm.state==='running'&&!vm.error&&capabilities.operations.vm.includes('console')&&!pending.includes(vm.id))act(vm,'console');}}><td><input type="radio" name="vm-selection" aria-label={`Select ${vm.name}`} checked={selected===vm.id} onChange={()=>setSelected(vm.id)}/></td><td><button className="resource-link" onClick={()=>open(vm.id)}>{vm.name}</button></td><td>{vm.state}</td><td>{vm.managed?'Managed by VirtuFold':'Not managed by VirtuFold'}</td><td>{vm.guestProfile??'Unknown'}</td><td>{vm.cpu??'?'} vCPU / {vm.ram??'?'} MiB</td><td>{(vm.networks??vm.hardware?.nics.map(n=>n.network)??[]).map(id=>networks.find(n=>n.id===id)?.name??id).join(', ')||'None'}</td><td>{vm.managed?(vm.media?'ISO mounted':'ISO ejected'):'Unknown'}</td></tr>)}</tbody></table></div>
      {pending.includes('refresh')&&<p role="status">Loading VM inventory...</p>}{!pending.includes('refresh')&&!visible.length&&<p role="status">{all.length?'No VMs match these filters.':'No local virtual machines. Choose Create to install one.'}</p>}
    </>}
    <div hidden={view!=='create'}><ResourcePage kind="Virtual machine setup" title="Create a virtual machine" trail="Virtual machines" back={back}>
      <nav className="create-steps" aria-label="Create VM steps">{steps.map(name=><button key={name} aria-current={step===name?'step':undefined} onClick={()=>goStep(name)}>{name}</button>)}</nav>
      <p>{capabilities.description}</p>
      <form ref={createForm} key={createGeneration} className="vm-create"
        onChange={event=>{setDirty(true);setReview(Object.fromEntries([...new FormData(event.currentTarget)].map(([k,v])=>[k,String(v)])));}}
        onInvalidCapture={event=>{event.preventDefault();const field=event.target as HTMLInputElement;const panel=field.closest<HTMLElement>('[data-step]');if(panel?.dataset.step)setStep(panel.dataset.step);setError(field.validationMessage||'Check the required fields.');requestAnimationFrame(()=>field.focus());}}
        onSubmit={(event) => {
          event.preventDefault();
          if(step!=='Review + create'){goStep('Review + create');return;}
          const f = new FormData(event.currentTarget);
          if(!iso.trim()){setStep('Installation');setError('Choose an installer ISO.');return;}
          const install=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('name')!=="createOnly";
          if (capabilities.acceleratorSelection && !acceleratorAllowed) {setError("Choose an available accelerator. No fallback is selected automatically.");return;}
          void run("create", {
            ...(capabilities.acceleratorSelection ? {accelerator} : {}),
            guestProfile:f.get("guestProfile"),
            ...(capabilities.acceleratorSelection?{secureBoot:f.get('guestProfile')==='windows11'||f.get('secureBoot')==='on'}:{}),
            rdpPort:f.get("rdpPort")?Number(f.get("rdpPort")):null,
            name: f.get("name"),
            ...(capabilities.networkSelection==="id"?{networkId:f.get("network")}:{network:f.get("network")}),
            iso: f.get("iso"),
            cpu: Number(f.get("cpu")),
            ram: Number(f.get("ram")),
            size: Number(f.get("size")),
            ...(capabilities.acceleratorSelection?{hardware:{...hardware,nics:[{id:crypto.randomUUID(),model:String(f.get('primaryModel')??(guestProfile==='linux-bios'?'virtio-net-pci':'e1000e')),network:String(f.get('network'))},...hardware.nics]}}:{}),
            port: f.get("port") ? Number(f.get("port")) : null,
          }, install);
        }}
      >
        <div className="create-panel" data-step="Basics" hidden={step!=='Basics'}><h2>Basics</h2>
        <label>
          VM name
          <input
            name="name"
            required
            pattern="[a-zA-Z][a-zA-Z0-9_\-]{0,62}"
            placeholder="linux-lab"
          />
        </label>
        <label>Guest profile<select name="guestProfile" aria-label="Guest profile" value={guestProfile} onChange={e=>{setGuestProfile(e.target.value);setHardware(initialHardware(e.target.value,e.target.value==='windows11'?guestRequirements?.windows11.controller:undefined));}}>
          {capabilities.guestProfiles.map(profile=><option key={profile} value={profile} disabled={(profile==="windows10-uefi"&&!firmware?.available)||(profile==='windows11'&&!guestRequirements?.windows11.available)}>{profile==='windows11'?'Windows 11 - Secure Boot / TPM 2.0':profile==="windows10-uefi"?"Windows 10 - UEFI / SATA / e1000e":"Linux - BIOS"}</option>)}
          {!capabilities.guestProfiles.includes('windows11')&&<option value="windows11" disabled>Windows 11 · unavailable on this host</option>}
        </select></label>
        {capabilities.acceleratorSelection && <><label>Accelerator<select name="accelerator" aria-label="Accelerator" required value={accelerator} onChange={e=>setAccelerator(e.target.value)}><option value="">Choose explicitly</option>{accelerators.map(a=><option value={a.id} key={a.id} disabled={!a.available||(guestProfile==='windows11'&&!(guestRequirements?.windows11.accelerators??[]).includes(a.id))}>{a.id}{a.available?'':' · unavailable'}{guestProfile==='windows11'&&!(guestRequirements?.windows11.accelerators??[]).includes(a.id)?' · not supported for Windows 11':''}</option>)}</select></label><div>{accelerators.map(a=><p key={a.id}>{a.id}: {a.reason}</p>)}<p>Unavailable or unknown accelerators block creation. Software emulation must be selected explicitly; VirtuFold does not silently fall back.</p></div></>}
        <label>
          Virtual CPUs
          <input
            type="number"
            name="cpu"
            key={guestProfile+'-cpu'}
            min={guestProfile==='windows11'?2:1}
            max="16"
            defaultValue={guestProfile==='windows11'?4:2}
            required
          />
        </label>
        <label>
          Memory (MiB)
          <input
            type="number"
            name="ram"
            key={guestProfile+"-ram"}
            min={guestProfile==='windows11'?4096:guestProfile==="windows10-uefi"?2048:512}
            max="32768"
            defaultValue={guestProfile==='windows11'?8192:guestProfile==="windows10-uefi"?4096:2048}
            required
          />
        </label>
        </div>
        <div className="create-panel" data-step="Installation" hidden={step!=='Installation'}><h2>Installation</h2>{view==='create'&&step==='Installation'?<IsoChooser value={iso} change={file=>{setIso(file);setDirty(true);setReview(previous=>({...previous,iso:file}));}} example={isoExample} images={images}/>:<input type="hidden" name="iso" value={iso}/>}</div>
        <div className="create-panel" data-step="Networking" hidden={step!=='Networking'}><h2>Networking</h2>
        <label>
          Virtual network
          <select name="network" aria-label="Virtual network" defaultValue="" required>
            <option value="">Choose connectivity explicitly</option>
            {networks.map((n) => (
              <option key={n.id} value={n.id}>{n.name}</option>
            ))}
          </select>
        </label>
        {capabilities.acceleratorSelection&&<label>Primary NIC model<select name="primaryModel" key={guestProfile+'-nic'} defaultValue={guestProfile==='linux-bios'?'virtio-net-pci':'e1000e'}>{['virtio-net-pci','e1000e','rtl8139'].map(model=><option key={model}>{model}</option>)}</select></label>}
        {capabilities.acceleratorSelection&&<CreateHardware section="Networking" value={hardware} change={value=>{setHardware(value);setDirty(true);}} profile={guestProfile} networks={networks} tpmAvailable={Boolean(nativeTpm?.available)}/>}
        </div>
        <div className="create-panel" data-step="Disks" hidden={step!=='Disks'}><h2>Disks</h2>
        <label>
          System disk (GiB)
          <input
            type="number"
            name="size"
            key={guestProfile+"-disk"}
            min={guestProfile==='windows11'?64:guestProfile==="windows10-uefi"?32:1}
            max="512"
            defaultValue={guestProfile==='windows11'||guestProfile==="windows10-uefi"?64:16}
            required
          />
        </label>
        {capabilities.acceleratorSelection&&<CreateHardware section="Disks" value={hardware} change={value=>{setHardware(value);setDirty(true);}} profile={guestProfile} networks={networks} tpmAvailable={Boolean(nativeTpm?.available)}/>}
        </div>
        <div className="create-panel" data-step="Console" hidden={step!=='Console'}><h2>Console</h2>
        {capabilities.operations.vm.includes("rdp") && <label>Enhanced session local port (optional)<input name="rdpPort" type="number" min="1024" max="65535" placeholder="e.g. 13389; requires NAT and guest RDP" /></label>}
        {capabilities.serialPort && <label>
          Serial port (optional)
          <input
            type="number"
            name="port"
            min="1024"
            max="65535"
            placeholder="Local TCP listener"
          />
        </label>}
        </div>
        <div className="create-panel" data-step="Hardware" hidden={step!=='Hardware'}><h2>Hardware</h2>
        {capabilities.acceleratorSelection&&<CreateHardware section="Hardware" value={hardware} change={value=>{setHardware(value);setDirty(true);}} profile={guestProfile} networks={networks} tpmAvailable={Boolean(nativeTpm?.available)}/>}
        </div>
        <div className="create-panel" data-step="Firmware" hidden={step!=='Firmware'}><h2>Firmware</h2>
        {guestProfile==='windows10-uefi'&&<label><input name="secureBoot" type="checkbox" disabled={!guestRequirements?.windows11.secureBoot} />Secure Boot with enrolled Microsoft keys (requires matching protected firmware)</label>}
        <p>{guestProfile==='linux-bios'?'BIOS firmware.':guestProfile==='windows11'?'Protected UEFI, enrolled Secure Boot and persistent TPM 2.0 are mandatory.':'UEFI with private persistent variables. Select enrolled Secure Boot below when the matching protected runtime is available.'}</p>
        <p>{firmware?.reason}</p><p>{guestRequirements?.windows11.reason}</p>
        </div>
        <div className="create-panel" data-step="Review + create" hidden={step!=='Review + create'}><h2>Review + create</h2>
          <Essentials values={[['Name',review.name],['Guest profile',guestProfile],['CPU / memory',`${review.cpu??(guestProfile==='windows11'?4:2)} vCPU / ${review.ram??(guestProfile==='windows11'?8192:guestProfile==='windows10-uefi'?4096:2048)} MiB`],['System disk',`${review.size??(guestProfile==='linux-bios'?16:64)} GiB`],['Network',networks.find(n=>n.id===review.network)?.name??review.network??'Choose connectivity explicitly'],['Installer ISO',iso||'Required'],...(capabilities.acceleratorSelection?[['Accelerator',accelerator],['Controller / display',`${hardware.controller} / ${hardware.display}`],['Additional devices',`${hardware.nics.length} NICs / ${hardware.disks?.length??0} owned disks`]] as [string,string][]:[])]}/>
        <button className="primary" disabled={creating || !capabilities.operations.vm.includes("create") || (capabilities.acceleratorSelection && !acceleratorAllowed)}>
          Create and start installation
        </button>
        <button name="createOnly" type="submit" disabled={creating || !capabilities.operations.vm.includes("create") || (capabilities.acceleratorSelection && !acceleratorAllowed)}>Create without starting</button>
        </div>
      </form>
      <div className="command-bar"><button disabled={steps.indexOf(step)===0} onClick={()=>setStep(steps[steps.indexOf(step)-1])}>Previous</button><button disabled={steps.indexOf(step)===steps.length-1} onClick={()=>setStep(steps[steps.indexOf(step)+1])}>Next</button><button disabled={creating} onClick={cancelCreate}>Cancel</button></div>
    </ResourcePage></div>
    {view==='restore'&&<ResourcePage kind="Backup recovery" title="Restore a virtual machine" trail="Virtual machines" back={back}><VmBackups existingIds={all.map(vm=>vm.id)} busyChanged={backupBusyChanged} restored={id=>{setImportNotice('Backup restored. Review Configuration before starting your VM.');setView(id);setSection('Overview');void run();refresh();}}/></ResourcePage>}
    {view==='automated'&&<AutomatedVmCreate capabilities={capabilities} networks={automationNetworks} accelerators={accelerators} cancel={back} busyChanged={backupBusyChanged} complete={id=>{setView(id);setSection('Overview');void run();refresh();}}/>}
    {view==='import'&&<VmImport capabilities={capabilities} networks={networks} accelerators={accelerators} busyChanged={workflowBusy} dirtyChanged={workflowDirty} cancel={back} complete={id=>{setImportNotice('Import completed. Review Configuration before starting your VM.');setView(id);setSection('Overview');void run();refresh();}}/>}
    {view!=='automated'&&view!=='restore'&&view!=='list'&&view!=='create'&&view!=='import'&&view!=='restore'&&<ResourcePage kind="Virtual machine" title={current?.name??view} testId={current?"persistent-vm":undefined} trail="Virtual machines" back={back} commands={<><button disabled={current?.state!=='running'||Boolean(current?.error)} onClick={()=>setSection('Connect')}>Connect</button>{command(current,'start',current?.media?'Continue setup':'Start VM')}{command(current,'shutdown','Shut down')}{current?.managed!==false&&command(current,'reboot',capabilities.reboot==='hard-reset'?'Reset VM':'Reboot VM')}{current?.managed&&command(current,'remove','Remove VM')}<button onClick={()=>{void run();refresh();}}>Refresh VMs</button></>} menu={<VmBladeMenu section={section} select={name=>{if(!backupBusy)setSection(name);}} managed={Boolean(current?.managed)} running={current?.state==='running'&&!current.error&&!pending.includes(current.id)} consoleAvailable={capabilities.operations.vm.includes('console')} rdpAvailable={Boolean(current?.rdpPort)&&capabilities.operations.vm.includes('rdp')&&rdpClient?.available!==false} connect={action=>current&&act(current,action)}/>}>
      {!current&&<p role="status">VM identity retained. Refresh VMs to load its current details.</p>}
      {current&&<article>
       {!['Snapshots','Backups'].includes(section)&&<><h2>{section}</h2><span>{current.state} · {current.media?'ISO mounted':'ISO ejected'}</span></>}
       {current.error&&<p role="alert">{current.error} Lifecycle and removal controls are disabled. Refresh VMs and inspect ownership.</p>}
       {current.recoverableRemoval&&<button disabled={pending.includes(current.id)} onClick={()=>{if(confirm('Resume permanent removal of '+current.name+' and its owned firmware/TPM state? Independent disks and original ISOs remain.'))void run('/'+current.id+'/remove');}}>Resume removal</button>}
       {section==='Overview'&&<Essentials values={[["Host","Local workstation"],["Ownership",current.managed?'Managed by VirtuFold':'Not managed by VirtuFold'],['Status',current.state],['Guest profile',current.guestProfile],['Backend',capabilities.label],['Size',`${current.cpu??'?'} vCPU / ${current.ram??'?'} MiB`],['Firmware',current.firmwareConfig?.mode??(current.guestProfile==='linux-bios'?'BIOS':current.guestProfile==='windows10-uefi'?'UEFI':'Unknown')]]}/>}
       {section==='Connect'&&<>{capabilities.operations.vm.includes('configure-console')&&current.managed&&current.state==='shut off'&&(!current.remoteConsoleAvailable||current.consolePointerConfigured===false)&&<button onClick={()=>void run('/'+current.id+'/configure-console')}>{current.remoteConsoleAvailable?'Update console input (requires shutdown)':'Enable browser console (requires shutdown)'}</button>}{capabilities.operations.vm.includes('remote-console')&&<><RemoteConsole id={current.id} active={current.state==='running'&&current.remoteConsoleAvailable===true} reason={current.state!=='running'?'Start the VM to use its browser console.':'Restart this VM with the current VNC-enabled runtime to enable browser viewing. Native console access remains available.'}/>{current.state==='running'&&current.remoteConsoleAvailable&&<RemoteAccess id={current.id}/>}</>}<p>Open console and Open desktop use the QEMU display or Linux viewer. Firmware, installation and guest login do not require guest networking. VirtuFold stores no guest credentials.</p>{current.rdpPort&&command(current,'rdp','Open enhanced session')}{rdpClient&&<p>{rdpClient.reason}</p>}</>}
       {section==='Backups'&&current.managed&&capabilities.operations.vm.includes('backup-create')&&<VmBackups id={current.id} name={current.name} existingIds={all.map(vm=>vm.id)} stopped={current.state==='shut off'&&!current.error&&!pending.includes(current.id)} busyChanged={backupBusyChanged}/>}
       {section==='Snapshots'&&current.managed&&capabilities.operations.vm.includes('snapshots')&&<VmSnapshots key={current.id} id={current.id} stopped={current.state==='shut off'&&!current.error&&!pending.includes(current.id)} changed={()=>{void run();refresh();}}/>}
       {section==='Backups'&&current.managed&&capabilities.operations.vm.includes('backup-create')&&<VmSchedules vmId={current.id}/>}
       {section==='Networking'&&<VmDiagnostics vmId={current.id}/>}
       {section==='Disks'&&current.managed&&capabilities.operations.vm.includes('export-disk')&&<VmExport id={current.id} stopped={current.state==='shut off'&&!current.error&&!pending.includes(current.id)} busyChanged={backupBusyChanged}/>}
       {section==='Overview'&&<VmLifecycleActions vm={current} clonable={capabilities.operations.vm.includes('clone')} resizable={capabilities.operations.vm.includes('resize')} busyChanged={backupBusyChanged} changed={id=>{if(id){setView(id);setSection('Overview');}void run();refresh();}}/>}
       {section==='Operating system'&&<><Essentials values={[["Guest profile",current.guestProfile],["Firmware",current.firmwareConfig?.mode??(current.guestProfile==='linux-bios'?'BIOS':current.guestProfile==='windows10-uefi'?'UEFI':'Unknown')],["TPM",current.hardware?.tpm??'Not reported']]}/><p>The guest profile describes configured hardware. The guest's installed OS version and security readiness are not reported by inventory.</p></>}
       {section==='Resource visualizer'&&<><p>Actual VM device connections from the saved profile. This is not a guest network-discovery result.</p><div className="vm-resource-graph"><strong>{current.name}</strong>{current.hardware?.nics.map((nic,i)=><div className="branch" key={nic.id??i}>NIC {i+1} · {nic.model}<p>{networks.find(n=>n.id===nic.network)?.name??nic.network}</p><small>{nic.mac??'Identity assigned by VM'}</small></div>)}<div className="branch">System disk<p>{current.disk}</p></div>{current.ownedDisks?.filter(disk=>current.hardware?.disks?.some(d=>d.id===disk.id)).map(disk=><div className="branch" key={disk.id}>Owned data disk · {disk.size} GiB<p>{disk.id}</p></div>)}{current.hardware?.externalDisks?.map(id=><div className="branch" key={id}>Independent data disk<p>{id}</p></div>)}</div></>}
       {section==='Networking'&&<><p>NIC changes require shutdown. Use Configuration for VM-owned NICs and Network interfaces for independent NIC resources.</p>{current.hardware?.nics.map((nic,i)=><p key={nic.id??i}>NIC {i+1}: {nic.model} · {networks.find(n=>n.id===nic.network)?.name??nic.network} · {nic.mac??'Assigned by VM identity'}</p>)}</>}
       {section==='Disks'&&<><p>System disk: {current.disk}. VM-owned disks are deleted with this VM; independent disks survive. Attachments and controller changes require shutdown.</p>{current.ownedDisks?.map(disk=><p key={disk.id}>{disk.id} · {disk.size} GiB</p>)}</>}
       {section==='Installation media'&&<>{current.media&&command(current,'eject','Eject ISO')}{capabilities.operations.vm.includes('mount')&&(capabilities.mediaMount==='owned-installer'?(!current.media&&command(current,'mount','Mount installer copy')):<form onSubmit={e=>{e.preventDefault();void run('/'+current.id+'/mount',{iso:new FormData(e.currentTarget).get('iso')});}}><IsoChooser key={current.id} label="ISO to mount" value={mediaIso} change={setMediaIso} example={isoExample} images={images}/><button disabled={current.state!=='shut off'||Boolean(current.error)||pending.includes(current.id)}>Mount ISO (requires shutdown)</button></form>)}</>}
       {section==='Configuration'&&current.managed&&capabilities.operations.vm.includes('configure')&&(current.hardware?<HardwareEditor key={JSON.stringify([current.cpu,current.ram,current.hardware])} cpu={current.cpu} ram={current.ram} networks={networks} ownedDisks={current.ownedDisks??[]} rdpPort={current.rdpPort??null} hardware={current.hardware} nativeTpm={nativeTpm} guestProfile={current.guestProfile} qualifiedController={guestRequirements?.windows11.controller} disabled={current.state!=='shut off'||Boolean(current.error)||pending.includes(current.id)} save={data=>void run('/'+current.id+'/configure',data)}/>:<CpuMemoryEditor key={JSON.stringify([current.cpu,current.ram])} cpu={current.cpu} ram={current.ram} disabled={current.state!=='shut off'||Boolean(current.error)||pending.includes(current.id)} save={data=>void run('/'+current.id+'/configure',data)}/>)}
      </article>}
    </ResourcePage>}
    {creating&&<p role="status">Importing ISO... Other VMs remain available. <button onClick={back}>Return to inventory</button></p>}
    {Object.entries(notices).map(([key,notice])=>notice&&<p key={key} role="status">{notice}</p>)}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
