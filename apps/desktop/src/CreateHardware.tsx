import type {Hardware} from './HardwareEditor';
export function initialHardware(profile:string,controller?:string):Hardware{
 return {version:1,controller:controller??(profile==='linux-bios'?'virtio':'sata'),display:'VGA',bootOrder:'dc',tpm:profile==='windows11'?'tpm-crb':'none',nics:[],disks:[]};
}
export function CreateHardware({value,change,networks,profile,tpmAvailable,section}:{value:Hardware;change:(value:Hardware)=>void;networks:{id:string;name:string}[];profile:string;tpmAvailable:boolean;section:'Disks'|'Networking'|'Hardware'}){
 const set=(patch:Partial<Hardware>)=>change({...value,...patch});
 return <>
 {section==='Disks'&&<>
  <label>System disk controller<select value={value.controller} onChange={e=>set({controller:e.target.value})}>{['virtio','ide','sata','nvme'].map(c=><option key={c} disabled={profile==='windows11'&&c!==value.controller} value={c}>{c.toUpperCase()}</option>)}</select></label>
  <p>Guest drivers must support this controller. Additional owned disks are deleted with this VM. Independent disks remain separate resources.</p>
  {(value.disks??[]).map((disk,i)=><div className="inline-fields" key={disk.id}><label>Data disk {i+1} (GiB)<input type="number" min="1" max="512" required value={disk.size} onChange={e=>set({disks:value.disks!.map(d=>d.id===disk.id?{...d,size:Number(e.target.value)}:d)})}/></label><button type="button" onClick={()=>set({disks:value.disks!.filter(d=>d.id!==disk.id)})}>Remove data disk {i+1}</button></div>)}
  <button type="button" disabled={(value.disks?.length??0)>=(value.controller==='ide'?2:4)} onClick={()=>set({disks:[...(value.disks??[]),{id:crypto.randomUUID(),size:8}]})}>Add data disk</button>
 </>}
 {section==='Networking'&&<>
  <p>The primary NIC uses the network selected above. Additional NICs each require an explicit network. All hardware changes after creation require shutdown.</p>
  {value.nics.map((nic,i)=><div className="inline-fields" key={nic.id}><label>Additional NIC {i+1} model<select value={nic.model} onChange={e=>set({nics:value.nics.map((n,j)=>i===j?{...n,model:e.target.value}:n)})}>{['e1000e','virtio-net-pci','rtl8139'].map(m=><option key={m}>{m}</option>)}</select></label><label>Additional NIC {i+1} network<select required value={nic.network} onChange={e=>set({nics:value.nics.map((n,j)=>i===j?{...n,network:e.target.value}:n)})}><option value="">Choose connectivity explicitly</option>{networks.map(n=><option key={n.id} value={n.id}>{n.name}</option>)}</select></label><button type="button" onClick={()=>set({nics:value.nics.filter((_,j)=>j!==i)})}>Remove additional NIC {i+1}</button></div>)}
  <button type="button" disabled={value.nics.length>=7} onClick={()=>set({nics:[...value.nics,{id:crypto.randomUUID(),model:profile==='linux-bios'?'virtio-net-pci':'e1000e',network:''}]})}>Add NIC</button>
 </>}
 {section==='Hardware'&&<>
  <label>Display adapter<select value={value.display} onChange={e=>set({display:e.target.value})}><option value="VGA">Standard VGA</option><option value="virtio-vga">VirtIO VGA (requires guest drivers)</option></select></label>
  <label>Boot order<select value={value.bootOrder} onChange={e=>set({bootOrder:e.target.value})}><option value="dc">Optical then disk</option><option value="cd">Disk then optical</option><option value="c">Disk only</option></select></label>
  <label>Virtual TPM<select value={value.tpm??'none'} onChange={e=>set({tpm:e.target.value as 'none'|'tpm-crb'})}><option value="none" disabled={profile==='windows11'}>Disabled</option><option value="tpm-crb" disabled={!tpmAvailable||profile==='linux-bios'}>TPM 2.0 - persistent CRB</option></select></label>
  <p>TPM state is created once and retained with private firmware variables. Back it up with stopped guest disks. TPM snapshots and migration are unavailable.</p>
 </>}
 </>;
}
