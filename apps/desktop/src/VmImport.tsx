import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Check,FileInput,Upload} from 'lucide-react';
import {apiFetch} from './local';
import {ResourcePage,Essentials} from './ResourcePage';
import type {Capabilities} from './Host';
const steps=['Source','Destination','Review + import'] as const;
type Step=typeof steps[number];
export function VmImport({capabilities,networks,accelerators,complete,cancel,busyChanged,dirtyChanged}:{capabilities:Capabilities;networks:{id:string;name:string}[];accelerators:{id:string;available:boolean}[];complete:(id:string)=>void;cancel:()=>void;busyChanged?:(busy:boolean)=>void;dirtyChanged?:(dirty:boolean)=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[step,setStep]=useState<Step>('Source');
 const [file,setFile]=useState(''),[dirty,setDirty]=useState(false),[review,setReview]=useState<Record<string,string>>({});
 const mounted=useRef(false);
 const form=useRef<HTMLFormElement>(null),stepHeading=useRef<HTMLHeadingElement>(null),errorBox=useRef<HTMLParagraphElement>(null);
 const definition=/\.(vbox|ovf)$/i.test(file.trim());
 useEffect(()=>{if(mounted.current)stepHeading.current?.focus();else mounted.current=true;},[step]);
 useEffect(()=>{if(error)errorBox.current?.focus();},[error]);
 useEffect(()=>{dirtyChanged?.(dirty);return()=>dirtyChanged?.(false);},[dirty,dirtyChanged]);
 useEffect(()=>{busyChanged?.(busy);return()=>busyChanged?.(false);},[busy,busyChanged]);
 useEffect(()=>{
  const warn=(event:BeforeUnloadEvent)=>{if(busy||dirty)event.preventDefault();};
  window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);
 },[busy,dirty]);
 function leave(){if(!busy&&(!dirty||confirm('Discard this unsaved import setup? No VM has been imported.')))cancel();}
 function validateThrough(index:number){
  for(const name of steps.slice(0,index+1)){
   const inputs=form.current?.querySelectorAll<HTMLInputElement|HTMLSelectElement>(`[data-import-step="${name}"] input, [data-import-step="${name}"] select`)??[];
   for(const input of inputs)if(!input.checkValidity()){
    setStep(name);requestAnimationFrame(()=>input.reportValidity());return false;
   }
  }
  return true;
 }
 function navigate(next:Step){
  if(busy)return;
  const index=steps.indexOf(next);
  if(index>steps.indexOf(step)&&!validateThrough(index-1))return;
  if(form.current)setReview(Object.fromEntries([...new FormData(form.current)].map(([key,value])=>[key,String(value)])));
  setStep(next);
 }
 async function submit(event:React.FormEvent){
  event.preventDefault();if(busy)return;
  if(step!=='Review + import'){navigate(steps[steps.indexOf(step)+1]);return;}
  if(!validateThrough(2)||!form.current)return;
  const data=Object.fromEntries(new FormData(form.current));setBusy(true);setError('');
  try{
   const session=await apiFetch('/api/session');if(!session.ok)throw Error('Could not open local session');const {token}=await session.json();
   const response=await apiFetch('/api/persistent-vms/import',{method:'POST',headers:{'Content-Type':'application/json','X-VirtuFold-Token':token},body:JSON.stringify({...data,file:file.trim(),cpu:Number(data.cpu),ram:Number(data.ram),sourceStopped:data.sourceStopped==='on'})});
   const result=await response.json();if(!response.ok)throw Error(result.error);
   setDirty(false);complete(result.id);
  }catch(e){setError(String(e));}finally{setBusy(false);}
 }
 return <ResourcePage kind="Virtual machine import" title="Import a virtual machine" trail="Virtual machines" back={leave} busy={busy}>
  <p className="page-intro">Bring an existing VM into your workspace. Import creates a separate copy and keeps the source files intact.</p>
  <nav className="workflow-steps" aria-label="Import VM steps">{steps.map((name,index)=><button key={name} type="button" disabled={busy} aria-current={step===name?'step':undefined} onClick={()=>navigate(name)}><span className="step-number">{steps.indexOf(step)>index?<Check size={14} aria-hidden="true"/>:index+1}</span>{name}</button>)}</nav>
  <form ref={form} className="portal-form import-form" noValidate onChange={()=>setDirty(true)} onSubmit={submit} aria-busy={busy}>
   <fieldset className="workflow-fields" disabled={busy}>
    <section data-import-step="Source" hidden={step!=='Source'}>
     <div className="section-heading"><FileInput size={20} aria-hidden="true"/><div><h2 ref={step==='Source'?stepHeading:undefined} tabIndex={-1}>Choose your source</h2><p>Use a file on the workstation running VirtuFold.</p></div></div>
     <div className="import-formats"><span><b>VirtualBox</b>.vbox · .vdi</span><span><b>Hyper-V</b>.vhd · .vhdx</span><span><b>VMware</b>Monolithic .vmdk</span><span><b>Portable disks</b>.qcow2 · .raw · single-disk .ovf</span></div>
     <label>Source file on host<input name="file" value={file} onChange={e=>setFile(e.target.value)} required placeholder="Absolute path to .vbox, .ovf or disk image"/></label>
     <label>Imported VM name<input aria-label="Imported VM name" aria-describedby="import-name-help" name="name" required pattern="[A-Za-z][A-Za-z0-9_\-]{0,62}" autoComplete="off"/><small id="import-name-help">Start with a letter. Use letters, numbers, underscores or hyphens.</small></label>
     <div className="portal-notice">Keep the source VM fully shut down throughout the import. Import supports one standalone disk.</div>
     <details className="portal-help"><summary>Supported formats and migration limits</summary><p>VirtualBox .vbox definitions require BIOS firmware and one standalone VDI. OVF imports require one local standalone disk, BIOS firmware and supported CPU, memory and disk-controller settings; networks and guest identities are not migrated. Extract and review OVA archives before selecting their .ovf descriptor. Full VMware .vmx and Hyper-V .vmcx configuration imports are not available. Consolidate snapshot/checkpoint chains and saved states, or decrypt encrypted disk containers in the source application first.</p></details>
    </section>
    <section data-import-step="Destination" hidden={step!=='Destination'}>
     <div className="section-heading"><div><h2 ref={step==='Destination'?stepHeading:undefined} tabIndex={-1}>Configure the destination</h2><p>{definition?'CPU, memory, BIOS firmware and IDE/SATA controller come from the source definition.':'Choose settings compatible with the operating system on your disk.'}</p></div></div>
     <fieldset className="destination-settings" disabled={definition} hidden={definition}>
      <div className="portal-form-grid"><label>Virtual CPUs<input name="cpu" type="number" min="1" max="16" defaultValue="2" required/></label><label>Memory (MiB)<input name="ram" type="number" min="512" max="32768" defaultValue="2048" required/></label>
       <label>Destination firmware<select name="guestProfile" defaultValue="linux-bios"><option value="linux-bios">BIOS</option>{capabilities.acceleratorSelection&&<option value="windows10-uefi">UEFI (fresh variables, no TPM)</option>}</select></label>
       <label>Disk controller<select name="controller" defaultValue="sata"><option value="sata">SATA</option>{capabilities.acceleratorSelection&&<option value="ide">IDE</option>}<option value="virtio">VirtIO (guest driver required)</option></select></label></div>
     </fieldset>
     {capabilities.acceleratorSelection?<><label>Accelerator<select aria-label="Import accelerator" name="accelerator" required defaultValue=""><option value="" disabled>Choose an accelerator</option>{accelerators.filter(a=>a.available).map(a=><option key={a.id} value={a.id}>{a.id==='tcg'?'Software emulation':`Hardware acceleration (${a.id.toUpperCase()})`}</option>)}</select></label><p className="field-help">The imported VM starts disconnected. Configure networking after reviewing the import.</p></>:<label>Virtual network<select aria-label="Import virtual network" name="networkId" required defaultValue=""><option value="" disabled>Choose a network</option>{networks.map(n=><option key={n.id} value={n.id}>{n.name}</option>)}</select></label>}
     <details className="portal-help"><summary>Firmware, drivers and recovery</summary><p>UEFI disk imports create fresh firmware variables. TPM state, Secure Boot settings, source hardware IDs and network settings are not migrated. Keep recovery keys and backups; guest driver or boot repair may be needed.</p></details>
    </section>
    <section data-import-step="Review + import" hidden={step!=='Review + import'}>
     <div className="section-heading"><div><h2 ref={step==='Review + import'?stepHeading:undefined} tabIndex={-1}>Review your import</h2><p>Check the destination before creating your independent copy.</p></div></div>
     <Essentials values={[
      ['Name',review.name],['Source file',file],['Destination',capabilities.label],
      ['CPU / memory',definition?'From source definition':`${review.cpu} vCPU / ${review.ram} MiB`],
      ['Firmware / controller',definition?'BIOS / from source definition':`${review.guestProfile==='windows10-uefi'?'UEFI':'BIOS'} / ${review.controller==='virtio'?'VirtIO':review.controller?.toUpperCase()}`],
      [capabilities.acceleratorSelection?'Accelerator':'Network',capabilities.acceleratorSelection?(review.accelerator==='tcg'?'Software emulation':`Hardware acceleration (${review.accelerator?.toUpperCase()})`):networks.find(n=>n.id===review.networkId)?.name],
     ]}/>
     <div className="portal-notice">Source files remain in place. Snapshot history and source TPM state are not migrated.</div>
     <label className="confirmation-field"><input name="sourceStopped" type="checkbox" required/>I have fully shut down the source VM and will keep it stopped during import.</label>
    </section>
   </fieldset>
   {error&&<p ref={errorBox} tabIndex={-1} className="portal-notice error-notice" role="alert">{error}</p>}
   {busy&&<div className="portal-notice operation-progress" role="status"><span className="progress-spinner" aria-hidden="true"/><div><b>Importing your VM</b><p>Copying and converting the disk. Keep VirtuFold running; large imports may take several minutes.</p></div></div>}
   <footer className="workflow-footer"><button type="button" disabled={busy} onClick={leave}>Cancel</button><span className="workflow-footer-spacer"/>{step!=='Source'&&<button type="button" disabled={busy} onClick={()=>navigate(steps[steps.indexOf(step)-1])}><ArrowLeft size={15} aria-hidden="true"/>Previous</button>}{step==='Review + import'?<button className="primary" type="submit" disabled={busy}><Upload size={15} aria-hidden="true"/>{busy?'Importing…':'Import a copy'}</button>:<button className="primary" type="button" disabled={busy} onClick={()=>navigate(steps[steps.indexOf(step)+1])}>Next<ArrowRight size={15} aria-hidden="true"/></button>}</footer>
  </form>
 </ResourcePage>;
}
