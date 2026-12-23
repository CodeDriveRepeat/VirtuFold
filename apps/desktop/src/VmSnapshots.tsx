import {useEffect,useState} from 'react';
import {apiFetch} from './local';
type Snapshot={id:string;name:string;createdAt:string};
export function VmSnapshots({id,stopped,changed}:{id:string;stopped:boolean;changed:()=>void}){
 const [rows,setRows]=useState<Snapshot[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[name,setName]=useState('');
 const endpoint='/api/persistent-vms/'+id+'/';
 async function load(){const response=await apiFetch(endpoint+'snapshots');const body=await response.json();if(!response.ok)throw Error(body.error);setRows(body);}
 useEffect(()=>{let active=true;void apiFetch(endpoint+'snapshots').then(async r=>{const b=await r.json();if(!r.ok)throw Error(b.error);if(active)setRows(b);}).catch(e=>{if(active)setError(String(e));});return()=>{active=false;};},[id]);
 async function act(action:string,snapshotId?:string){
  if(action==='snapshot-restore'&&!confirm('Restore this snapshot? Current VM-owned disks, settings, firmware and TPM state will be replaced. Changes since the snapshot will be lost.'))return;
  if(action==='snapshot-delete'&&!confirm('Permanently delete this snapshot? The current VM is retained.'))return;
  setBusy(true);setError('');
  try{
   const session=await apiFetch('/api/session');if(!session.ok)throw Error('Could not open local session');const {token}=await session.json();
   const response=await apiFetch(endpoint+action,{method:'POST',headers:{'Content-Type':'application/json','X-VirtuFold-Token':token},body:JSON.stringify({name,snapshotId})});const body=await response.json();if(!response.ok)throw Error(body.error);
   setName('');await load();changed();
  }catch(e){setError(String(e));}finally{setBusy(false);}
 }
 return <section><h2>Snapshots</h2><p>Shut down the VM before creating, restoring or deleting a snapshot. Snapshots capture powered-off state, without RAM. A direct-QEMU snapshot copies all VM-owned files, including firmware and TPM state; independent disks and NIC resources must be detached. Snapshots consume host storage and are not an off-host backup.</p>
  <form onSubmit={e=>{e.preventDefault();void act('snapshot-create');}}><label>Snapshot name<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)} disabled={busy||!stopped}/></label><button disabled={busy||!stopped||!name.trim()}>Create snapshot</button></form>
  <button disabled={busy} onClick={()=>void load().catch(e=>setError(String(e)))}>Refresh snapshots</button>
  {rows.map(s=><article key={s.id}><h3>{s.name}</h3><p>{new Date(s.createdAt).toLocaleString()}</p><button disabled={busy||!stopped} onClick={()=>void act('snapshot-restore',s.id)}>Restore {s.name}</button><button disabled={busy||!stopped} onClick={()=>void act('snapshot-delete',s.id)}>Delete {s.name}</button></article>)}
  {!rows.length&&!busy&&<p>No snapshots.</p>}{busy&&<p role="status">Snapshot operation in progress. Keep VirtuFold running.</p>}{error&&<p role="alert">{error}</p>}
 </section>;
}
