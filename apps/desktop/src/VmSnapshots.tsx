import {useEffect,useRef,useState} from 'react';
import {Camera,Plus,RefreshCw,RotateCcw,Trash2} from 'lucide-react';
import {apiFetch} from './local';
type Snapshot={id:string;name:string;createdAt:string};
export function VmSnapshots({id,stopped,changed}:{id:string;stopped:boolean;changed:()=>void}){
 const [rows,setRows]=useState<Snapshot[]>([]),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[name,setName]=useState(''),[notice,setNotice]=useState('');
 const refreshButton=useRef<HTMLButtonElement>(null),focusAfter=useRef<'name'|'refresh'|null>(null);
 const nameInput=useRef<HTMLInputElement>(null),active=useRef(true),sequence=useRef(0);
 const endpoint='/api/persistent-vms/'+id+'/';
 async function load(){
  const read=++sequence.current;setLoading(true);setError('');
  try{const response=await apiFetch(endpoint+'snapshots');const body=await response.json();if(!response.ok)throw Error(body.error);if(!Array.isArray(body))throw Error('Invalid snapshot inventory. Refresh to retry.');if(active.current&&read===sequence.current)setRows(body);}
  catch(e){if(active.current&&read===sequence.current)setError(String(e));}
  finally{if(active.current&&read===sequence.current)setLoading(false);}
 }
 useEffect(()=>{if(!busy&&focusAfter.current){(focusAfter.current==='name'?nameInput.current:refreshButton.current)?.focus();focusAfter.current=null;}},[busy]);
 useEffect(()=>{active.current=true;void load();return()=>{active.current=false;sequence.current++;};},[id]);
 async function act(action:string,snapshotId?:string){
  if(busy)return;
  if(action==='snapshot-restore'&&!confirm('Restore this snapshot? Current VM-owned disks, settings, firmware and TPM state will be replaced. Changes since the snapshot will be lost.'))return;
  if(action==='snapshot-delete'&&!confirm('Permanently delete this snapshot? The current VM is retained.'))return;
  setBusy(true);setError('');setNotice('');
  try{
   const session=await apiFetch('/api/session');if(!session.ok)throw Error('Could not open local session');const {token}=await session.json();
   const response=await apiFetch(endpoint+action,{method:'POST',headers:{'Content-Type':'application/json','X-VirtuFold-Token':token},body:JSON.stringify({name,snapshotId})});const body=await response.json();if(!response.ok)throw Error(body.error);
   if(!active.current)return;
   focusAfter.current=action==='snapshot-create'?'name':'refresh';
   setName('');await load();changed();setNotice(action==='snapshot-restore'?'Snapshot restored. Review the VM configuration before starting.':action==='snapshot-delete'?'Snapshot deleted. Your current VM is retained.':'Snapshot created.');
  }catch(e){if(active.current)setError(String(e));}finally{if(active.current)setBusy(false);}
 }
 return <section className="snapshots-panel" aria-busy={loading||busy}>
  <div className="section-heading"><div><h2>Snapshots</h2><p>Save a recovery point before making changes to this VM.</p></div><span className="resource-count">{loading?'Loading…':error?(rows.length?`Last known: ${rows.length}`:'Unavailable'):`${rows.length} ${rows.length===1?'snapshot':'snapshots'}`}</span></div>
  <p className="portal-notice">{stopped?'This VM is shut down and ready for snapshot operations.':'Shut down the VM to create, restore or delete a snapshot.'} Snapshots capture powered-off state, without RAM.</p>
  <form className="snapshot-create-bar" onSubmit={e=>{e.preventDefault();void act('snapshot-create');}}><label>Snapshot name<input ref={nameInput} required maxLength={100} placeholder="For example, Before system update" value={name} onChange={e=>setName(e.target.value)} disabled={busy||loading||!stopped}/></label><button className="primary" disabled={busy||loading||!stopped||!name.trim()}><Plus size={15} aria-hidden="true"/>Create snapshot</button><button ref={refreshButton} type="button" disabled={busy||loading} onClick={()=>void load()}><RefreshCw size={15} aria-hidden="true"/>Refresh snapshots</button></form>
  {busy&&<p className="portal-notice operation-progress" role="status"><span className="progress-spinner" aria-hidden="true"/>Snapshot operation in progress. Keep VirtuFold running.</p>}
  {notice&&<p className="portal-notice success-notice" role="status">{notice}</p>}
  {error&&<p className="portal-notice error-notice" role="alert">{error} Use Refresh snapshots to retry.</p>}
  {loading&&<p role="status">Loading snapshots…</p>}
  {!!rows.length&&<div className="resource-table-wrap"><table className="resource-table snapshot-table"><caption className="sr-only">Recovery points for this virtual machine</caption><thead><tr><th scope="col">Name</th><th scope="col">Created</th><th scope="col">Actions</th></tr></thead><tbody>{rows.map(s=><tr key={s.id}><td><Camera size={16} aria-hidden="true"/>{s.name}</td><td><time dateTime={s.createdAt}>{new Date(s.createdAt).toLocaleString()}</time></td><td><div className="table-actions"><button aria-label={`Restore ${s.name}`} disabled={busy||loading||!stopped} onClick={()=>void act('snapshot-restore',s.id)}><RotateCcw size={14} aria-hidden="true"/>Restore</button><button className="danger-action" aria-label={`Delete ${s.name}`} disabled={busy||loading||!stopped} onClick={()=>void act('snapshot-delete',s.id)}><Trash2 size={14} aria-hidden="true"/>Delete</button></div></td></tr>)}</tbody></table></div>}
  {!rows.length&&!loading&&!error&&<div className="portal-empty"><Camera size={32} aria-hidden="true"/><h3>No snapshots.</h3><p>Create your first recovery point before an update or configuration change.</p><button disabled={busy||!stopped} onClick={()=>nameInput.current?.focus()}>Name your first snapshot</button></div>}
  <details className="portal-help"><summary>What is included in a snapshot?</summary><p>Direct-QEMU snapshots copy all VM-owned files, including firmware and TPM state. Detach independent disks and NIC resources first. Libvirt snapshots currently require one managed BIOS disk without TPM/NVRAM. Snapshots consume local storage and are not an off-host backup.</p></details>
 </section>;
}
