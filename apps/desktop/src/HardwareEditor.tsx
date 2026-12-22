import {useState} from 'react';
export function CpuMemoryEditor({cpu,ram,disabled,save}:{cpu:number;ram:number;disabled:boolean;save:(data:{cpu:number;ram:number})=>void}) {
 return <details onDoubleClick={event=>event.stopPropagation()}><summary>Edit CPU and memory</summary>
  <p>Shut down this VM before editing. Changes apply on its next start.</p>
  <form onSubmit={event=>{event.preventDefault();const fields=new FormData(event.currentTarget);save({cpu:Number(fields.get('cpu')),ram:Number(fields.get('ram'))});}}>
   <fieldset disabled={disabled} className="hardware-fields">
    <label>Virtual CPUs<input name="cpu" type="number" min="1" max="16" defaultValue={cpu} required /></label>
    <label>Memory (MiB)<input name="ram" type="number" min="512" max="32768" defaultValue={ram} required /></label>
    <button type="submit">Save CPU and memory</button>
   </fieldset>
  </form>
 </details>;
}
export type Hardware = {version:1; controller:string; display:string; bootOrder:string; tpm?:'none'|'tpm-crb'; nics:{id?:string;resourceId?:string;mac?:string;model:string;network:string}[];disks?:{id:string;size:number}[];externalDisks?:string[]};
export function HardwareEditor({cpu,ram,rdpPort,hardware,ownedDisks,networks,disabled,save,nativeTpm,guestProfile,qualifiedController}:{cpu:number;ram:number;rdpPort:number|null;ownedDisks:{id:string;size:number}[];networks:{id:string;name:string}[];hardware:Hardware;disabled:boolean;save:(data:object)=>void;nativeTpm?:{available:boolean;reason:string};guestProfile?:string;qualifiedController?:string}) {
 const controller=guestProfile==='windows11'?(qualifiedController??hardware.controller):undefined;
 const [nics,setNics]=useState(hardware.nics);
 const [disks,setDisks]=useState(hardware.disks??[]);
 const [diskSize,setDiskSize]=useState(8);
 return <details onDoubleClick={e=>e.stopPropagation()}><summary>Edit hardware</summary>
  <p>All changes here require shutdown. Changing the disk controller may require guest drivers and can prevent an existing OS from booting. Live hot-plug is not implemented.</p>
  <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);save({cpu:Number(f.get('cpu')),ram:Number(f.get('ram')),rdpPort:f.get('rdpPort')?Number(f.get('rdpPort')):null,hardware:{version:1,controller:f.get('controller'),display:f.get('display'),bootOrder:f.get('bootOrder'),tpm:f.get('tpm')??hardware.tpm??'none',nics,disks,externalDisks:hardware.externalDisks??[]}});}}>
   <fieldset disabled={disabled} className="hardware-fields">
    <label>Virtual CPUs<input name="cpu" type="number" min={guestProfile==='windows11'?2:1} max="16" defaultValue={cpu} required /></label>
    <label>Memory (MiB)<input name="ram" type="number" min={guestProfile==='windows11'?4096:512} max="32768" defaultValue={ram} required /></label>
    <label>System disk controller<select name="controller" defaultValue={hardware.controller}><option value="virtio" disabled={Boolean(controller&&controller!=='virtio')}>VirtIO (requires guest drivers)</option><option value="ide" disabled={Boolean(controller&&controller!=='ide')}>IDE</option><option value="sata" disabled={Boolean(controller&&controller!=='sata')}>SATA / AHCI</option><option value="nvme" disabled={Boolean(controller&&controller!=='nvme')}>NVMe (requires a guest NVMe driver)</option></select></label>
    {guestProfile==='windows11'&&<p>Windows 11 controller changes require matching installation acceptance. {qualifiedController?`This runtime is qualified for ${qualifiedController.toUpperCase()}.`:'The current controller is retained while runtime qualification is unavailable.'}</p>}
    <label>Enhanced session local port<input name="rdpPort" type="number" min="1024" max="65535" defaultValue={rdpPort??''} placeholder="Optional; e.g. 13389" /></label>
    <p>Enhanced sessions forward a loopback-only NAT port to guest TCP 3389. Enable Remote Desktop and its firewall rule inside a supported Windows guest. Windows Home cannot host RDP. Guest credentials remain in the Microsoft RDP client.</p>
    <label>Display adapter<select name="display" defaultValue={hardware.display}><option value="VGA">Standard VGA</option><option value="virtio-vga">VirtIO VGA (requires guest drivers)</option></select></label>
    <label>Boot order<select name="bootOrder" defaultValue={hardware.bootOrder}><option value="dc">Optical then disk</option><option value="cd">Disk then optical</option><option value="c">Disk only</option></select></label>
    <label>Virtual TPM<select name="tpm" defaultValue={hardware.tpm??'none'}><option value="none" disabled={guestProfile==='windows11'}>Disabled (retain existing TPM state)</option><option value="tpm-crb" disabled={(!nativeTpm?.available||!['windows10-uefi','windows11'].includes(guestProfile??''))&&hardware.tpm!=='tpm-crb'}>TPM 2.0 (CRB, persistent per VM)</option></select></label>
    <p>{nativeTpm?.reason??'Native TPM runtime capability has not been reported.'} TPM currently requires the UEFI guest profile. Disabling retains its keys for re-enabling. Back up the stopped VM’s NVChip, tpm.json, firmware variables and disks together. Deleting the VM deletes its TPM state; losing it can make TPM-protected guest data inaccessible. Live TPM snapshots and migration are unavailable.</p>
    {nics.map((nic,i)=><div key={nic.id??i} className="nic-editor">{nic.resourceId&&<p>Independent NIC resource · {nic.resourceId}. Detach before editing on Network interfaces.</p>}<label>NIC {i+1} model<select disabled={Boolean(nic.resourceId)} value={nic.model} onChange={e=>setNics(nics.map((n,j)=>j===i?{...n,model:e.target.value}:n))}>{['virtio-net-pci','e1000e','rtl8139'].map(model=><option key={model}>{model}</option>)}</select></label><label>NIC {i+1} network<select disabled={Boolean(nic.resourceId)} value={nic.network} onChange={e=>setNics(nics.map((n,j)=>j===i?{...n,network:e.target.value}:n))}>{!networks.some(n=>n.id===nic.network)&&<option value={nic.network}>{nic.network} (missing)</option>}{networks.map(n=><option key={n.id} value={n.id}>{n.name}</option>)}</select></label><button type="button" onClick={()=>setNics(nics.filter((_,j)=>j!==i))}>Remove NIC {i+1}</button></div>)}
    <p>NIC MAC addresses: {nics.map((nic,index)=>`NIC ${index+1}: ${nic.mac??'assigned when saved'}`).join(' · ')||'None'}. Existing addresses are retained; shared LANs require distinct addresses.</p>
    <button type="button" disabled={nics.length>=8} onClick={()=>setNics([...nics,{id:crypto.randomUUID(),model:'e1000e',network:'Offline'}])}>Add NIC</button>
    <p>Additional disks use the selected storage controller. Independent disk resources are managed on the Disks page and survive VM deletion. Detaching keeps their files for reattachment. Removing the VM deletes all of its owned disks, including detached disks.</p>
    {disks.map(d=><div key={d.id}>{d.size} GiB · {d.id}<button type="button" onClick={()=>setDisks(disks.filter(old=>old.id!==d.id))}>Detach disk {d.id}</button></div>)}
    <label>New data disk size (GiB)<input type="number" min="1" max="512" value={diskSize} onChange={e=>setDiskSize(Number(e.target.value))} /></label>
    <button type="button" disabled={disks.length>=4 || !Number.isInteger(diskSize) || diskSize<1 || diskSize>512} onClick={()=>setDisks([...disks,{id:crypto.randomUUID(),size:diskSize}])}>Add data disk</button>
    {ownedDisks.filter(d=>!disks.some(old=>old.id===d.id)).map(d=><button type="button" key={d.id} disabled={disks.length>=4} onClick={()=>setDisks([...disks,d])}>Reattach {d.size} GiB · {d.id}</button>)}
    <button type="submit">Save hardware</button>
   </fieldset>
  </form>
 </details>;
}
