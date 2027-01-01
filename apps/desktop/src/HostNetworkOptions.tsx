import {useState} from 'react';
import {apiFetch} from './local';
import type {Host,Run} from './Host';
export type Attachment={nic:string;mode:'bridge'|'macvtap';vlan:number|null;tagging:boolean};
export function HostProtection(){
 const [rows,setRows]=useState<{label:string;value:string}[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function check(){setBusy(true);setError('');setRows([]);try{
  const response=await apiFetch('/api/host/protection');if(!response.ok)throw Error('Host status unavailable.');
  setRows(await response.json());
 }catch{setError('Host status unavailable.');}finally{setBusy(false);}}
 return <details><summary>Host firewall and antivirus</summary><p>These observations cover host services. Effective traffic policy, guest protection and upstream switch configuration require separate checks.</p><button disabled={busy} onClick={check}>{busy?'Checking…':'Check host protection'}</button>{error&&<p role="alert">{error}</p>}<dl>{rows.map(row=><div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl></details>;
}
export function LinuxLan({choices,run}:{choices:Attachment[];run:Run}){
 const [selection,select]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const current=choices.find(row=>row.mode+'/'+row.nic===selection);
 return <details><summary>Connect to a prepared Linux LAN</summary><p>Guests join the selected LAN and use its addressing and firewall policy. A macvtap guest can require a separate NIC for communication with its host.</p>
 {choices.length===0?<p>No active wired uplink or prepared LAN bridge was detected.</p>:<form onSubmit={async e=>{
  e.preventDefault();if(!current||busy)return;const form=e.currentTarget,values=new FormData(form);setBusy(true);setError('');
  try{await run('network',{name:values.get('name'),mode:current.mode,nic:current.nic});}
  catch{setError('Could not create the network. Refresh host inventory and check the selected interface.');}finally{setBusy(false);}
 }}><fieldset disabled={busy}><legend>LAN attachment</legend><label>Network name<input name="name" required pattern="[A-Za-z][A-Za-z0-9_\-]{0,50}"/></label>
 <label>Host attachment<select required value={selection} onChange={e=>select(e.target.value)}><option value="">Select an interface</option>{choices.map(c=><option key={c.mode+'/'+c.nic} value={c.mode+'/'+c.nic}>{c.nic} · {c.mode==='bridge'?'Layer 2 bridge':'macvtap'}{c.vlan?' · uplink VLAN '+c.vlan:''}</option>)}</select></label>
 <button type="submit" disabled={!current}>Create LAN network</button></fieldset>{error&&<p role="alert">{error}</p>}</form>}</details>;
}

export function Vlans({host,run}:{host:Host;run:Run}){
 const [edit,setEdit]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const bridges=(host.lanAttachments??[]).filter(row=>row.tagging);
 const rows=host.networks.filter(n=>n.vlanTags?.length);
 async function apply(action:string,data:object){
  if(busy)return;setBusy(true);setError('');
  try{await run(action,data);setEdit('');}catch(e){setError(e instanceof Error?e.message:'VLAN change failed. Refresh host inventory before retrying.');}finally{setBusy(false);}
 }
 return <section aria-label="VLAN management"><h2>VLANs</h2>
 <p>{host.direct?'Each VLAN connects untagged VM NICs on a separate host-local switch. Attach a VM NIC to the named network in VM networking settings. These VLANs have no physical uplink.':'Access VLANs use a prepared VLAN-filtering Linux bridge. Configure permitted VLANs on the physical switch and uplink. Guest NICs use untagged Ethernet.'}</p>
 <form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void apply('network',{name:data.get('name'),mode:host.direct?'vlan':'bridge',vlan:Number(data.get('vlan')),...(host.direct?{}:{nic:data.get('nic')})});}}>
 <fieldset disabled={busy||!host.capabilities?.operations.host.includes('network')||(!host.direct&&!bridges.length)}><legend>Create access VLAN</legend>
 <label>VLAN network name<input name="name" required pattern="[A-Za-z][A-Za-z0-9_\-]{0,50}"/></label>
 <label>VLAN ID<input name="vlan" type="number" min="1" max="4094" required/></label>
 {!host.direct&&<label>LAN bridge<select name="nic" required defaultValue=""><option value="">Choose a VLAN-aware bridge</option>{bridges.map(b=><option key={b.nic}>{b.nic}</option>)}</select></label>}
 <button type="submit">Create VLAN</button></fieldset></form>
 {!host.direct&&!bridges.length&&<p>Creating tagged access networks requires libvirt 11 or newer and a prepared VLAN-filtering Ethernet bridge. A prepared VLAN subinterface can also be selected under Linux LAN attachments.</p>}
 {rows.length?<table className="resource-table"><thead><tr><th>VLAN ID</th><th>Network</th><th>Attachment</th><th>VMs</th><th>Actions</th></tr></thead><tbody>{rows.map(n=>{
  const attached=host.machines.filter(vm=>vm.networks.includes(n.name)||vm.networks.includes(n.id));
  const referenced=host.networkInterfaces?.some(nic=>nic.network===n.name||nic.network===n.id);
  const locked=busy||!n.managed||attached.length>0||referenced;
  return <tr key={n.id}><td>{n.vlanTags!.join(', ')}</td><td>{n.label||n.name}</td><td>{n.nic}</td><td>{attached.map(vm=>vm.name).join(', ')||'None'}</td><td>
  {edit===n.id?<form onSubmit={e=>{e.preventDefault();void apply('update-vlan',{id:n.id,vlan:Number(new FormData(e.currentTarget).get('tag')),previousVlan:Number(n.vlanTags![0])});}}><label>New VLAN ID<input type="number" name="tag" min="1" max="4094" required defaultValue={n.vlanTags![0]}/></label><button disabled={locked}>Save VLAN</button><button type="button" disabled={busy} onClick={()=>setEdit('')}>Cancel</button></form>:<button disabled={locked||n.vlanTags!.length!==1||!host.capabilities?.operations.host.includes('update-vlan')} onClick={()=>setEdit(n.id)}>Edit VLAN ID</button>}
  <button disabled={locked||!host.capabilities?.operations.host.includes('remove-network')} onClick={()=>{if(confirm('Remove VLAN network '+(n.label||n.name)+'?'))void apply('remove-network',{id:n.id});}}>Remove VLAN</button></td></tr>;
 })}</tbody></table>:<p>No VLAN networks in this inventory.</p>}
 {error&&<p role="alert">{error}</p>}</section>;
}
