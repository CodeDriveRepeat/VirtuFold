import {useState} from 'react';
import {apiFetch} from './local';
import type {Capabilities} from './Host';
export function VmImport({capabilities,networks,accelerators,complete,cancel}:{capabilities:Capabilities;networks:{id:string;name:string}[];accelerators:{id:string;available:boolean}[];complete:(id:string)=>void;cancel:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 return <form className="resource-create" onSubmit={async e=>{
  e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));setBusy(true);setError('');
  try{
   const session=await apiFetch('/api/session');if(!session.ok)throw Error('Could not open local session');const {token}=await session.json();
   const response=await apiFetch('/api/persistent-vms/import',{method:'POST',headers:{'Content-Type':'application/json','X-VirtuFold-Token':token},body:JSON.stringify({...data,cpu:Number(data.cpu),ram:Number(data.ram),sourceStopped:data.sourceStopped==='on'})});
   const result=await response.json();if(!response.ok)throw Error(result.error);complete(result.id);
  }catch(e){setError(String(e));}finally{setBusy(false);}
 }}>
  <h2>Import a virtual machine</h2>
  <p>Copy a VirtualBox .vbox definition or a VDI, Hyper-V VHD/VHDX, or VMware monolithic VMDK disk. Originals remain unchanged. Snapshot/checkpoint chains, saved states and encrypted disks must be consolidated or decrypted in the source application first.</p>
  <fieldset disabled={busy}>
   <label>Source file on host<input name="file" required placeholder="Absolute path to .vbox or disk image"/></label>
   <label>Imported VM name<input name="name" required pattern="[A-Za-z][A-Za-z0-9_-]{0,62}"/></label>
   <p>A .vbox definition supplies its CPU, memory and IDE/SATA controller. This first definition importer supports one standalone VDI and BIOS firmware. Disk-only imports use the settings below; full VMware .vmx and Hyper-V .vmcx configuration import is not available.</p>
   <label>Virtual CPUs<input name="cpu" type="number" min="1" max="16" defaultValue="2" required/></label>
   <label>Memory (MiB)<input name="ram" type="number" min="512" max="32768" defaultValue="2048" required/></label>
   <label>Destination firmware<select name="guestProfile" defaultValue="linux-bios"><option value="linux-bios">BIOS</option>{capabilities.acceleratorSelection&&<option value="windows10-uefi">UEFI (fresh variables, no TPM)</option>}</select></label>
   <label>Disk controller<select name="controller" defaultValue="sata"><option value="sata">SATA</option>{capabilities.acceleratorSelection&&<option value="ide">IDE</option>}<option value="virtio">VirtIO (guest driver required)</option></select></label>
   <p>UEFI disk imports create fresh firmware variables. TPM state, Secure Boot settings, source hardware IDs and source network settings are not migrated. Keep recovery keys and backups; guest driver or boot repair may be needed.</p>
   {capabilities.acceleratorSelection?<><label>Accelerator<select aria-label="Import accelerator" name="accelerator" required defaultValue=""><option value="" disabled>Choose an accelerator</option>{accelerators.filter(a=>a.available).map(a=><option key={a.id}>{a.id}</option>)}</select></label><p>Imported VMs start disconnected. Configure networking after reviewing the import.</p></>:<label>Virtual network<select aria-label="Import virtual network" name="networkId" required defaultValue=""><option value="" disabled>Choose a network</option>{networks.map(n=><option key={n.id} value={n.id}>{n.name}</option>)}</select></label>}
   <label><input name="sourceStopped" type="checkbox" required/>I have fully shut down the source VM and will keep it stopped during import.</label>
   <button className="primary" type="submit">Import a copy</button><button type="button" onClick={cancel}>Cancel</button>
  </fieldset>
  {busy&&<p role="status">Copying and converting the disk. Keep VirtuFold running; large imports may take several minutes.</p>}{error&&<p role="alert">{error}</p>}
 </form>;
}
