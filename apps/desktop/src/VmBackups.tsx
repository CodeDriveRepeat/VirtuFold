import {useEffect,useState} from 'react';
import {Archive,CheckCircle,FolderOpen,RotateCcw} from 'lucide-react';
import {apiFetch} from './local';
type Verified={metadata?:{networks?:{definition?:{name:string};parentVnet?:{definition:{name:string}}}[]};id:string;backend:string;vmId:string;name:string;createdAt:string;files:{path:string;bytes:number;sha256:string}[]};
export function VmBackups({id,name,stopped=false,existingIds=[],busyChanged,restored}:{id?:string;name?:string;stopped?:boolean;existingIds?:string[];busyChanged?:(busy:boolean)=>void;restored?:(id:string)=>void}){
 const [destination,setDestination]=useState(''),[bundle,setBundle]=useState(''),[verified,setVerified]=useState<Verified|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>()=>busyChanged?.(false),[busyChanged]);
 async function request(url:string,body:object){
  const session=await apiFetch('/api/session');if(!session.ok)throw Error('Could not authorize the backup operation.');const {token}=await session.json();
  const response=await apiFetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-VirtuFold-Token':token},body:JSON.stringify(body)});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Backup operation failed.');return result;
 }
 async function act(action:'create'|'verify'|'restore'){
  if(busy)return;
  if(action==='restore'&&(!verified||!confirm(`Restore ${verified.name} from this backup? Its original identity will be restored as a stopped VM. Existing VMs will not be overwritten.`)))return;
  setBusy(true);busyChanged?.(true);setError('');setNotice('');
  try{
   if(action==='create'){
    const result=await request('/api/persistent-vms/'+id+'/backup-create',{destination});
    setBundle(result.bundle||destination);setVerified(result);setNotice('Backup created and verified. Keep another copy on a separate device.');
   }else if(action==='verify'){
    setVerified(null);const result=await request('/api/backups/verify',{bundle});setVerified(result);setNotice('All backup files passed integrity verification.');
   }else{
    const result=await request('/api/backups/restore',{bundle});setNotice('Backup restored. Review the stopped VM before starting it.');restored?.(result.id);
   }
  }catch(e){setError(e instanceof Error?e.message:String(e));if(action==='verify')setVerified(null);}
  finally{setBusy(false);busyChanged?.(false);}
 }
 const exists=Boolean(verified&&existingIds.includes(verified.vmId));
 return <section className="snapshots-panel" aria-busy={busy}>
  <div className="section-heading"><div><h2>{id?'Backups':'Restore from backup'}</h2><p>{id?`Create an independent powered-off copy of ${name||'this VM'}.`:'Recover a VM that is no longer present in this manager.'}</p></div><Archive aria-hidden="true"/></div>
  <p className="portal-notice">Backups include supported VM-owned disks and settings, without RAM. They can contain guest credentials and keys: choose private storage you trust. A checksum verifies integrity, not the publisher.</p>
  {id&&<form className="snapshot-create-bar" onSubmit={e=>{e.preventDefault();void act('create');}}>
   <label>New backup folder<input required value={destination} onChange={e=>setDestination(e.target.value)} disabled={busy} placeholder="Absolute path on your host or mounted backup drive"/></label>
   <button className="primary" disabled={busy||!stopped||!destination.trim()}><Archive size={16} aria-hidden="true"/>Create verified backup</button>
   {!stopped&&<p>Shut down this VM before backing it up.</p>}
  </form>}
  <form className="snapshot-create-bar" onSubmit={e=>{e.preventDefault();void act('verify');}}>
   <label>Existing backup folder<input required value={bundle} onChange={e=>{setBundle(e.target.value);setVerified(null);setNotice('');}} disabled={busy} placeholder="Absolute path to the complete backup folder"/></label>
   <button disabled={busy||!bundle.trim()}><CheckCircle size={16} aria-hidden="true"/>Verify backup</button>
  </form>
  {busy&&<p className="portal-notice operation-progress" role="status"><span className="progress-spinner" aria-hidden="true"/>Checking and copying VM data. Keep VirtuFold running; large disks can take time.</p>}
  {error&&<p className="portal-notice error-notice" role="alert">{error}</p>}
  {notice&&<p className="portal-notice success-notice" role="status">{notice}</p>}
  {verified&&<div className="portal-notice"><FolderOpen size={18} aria-hidden="true"/><div><strong>{verified.name}</strong><p>{verified.backend} · {verified.files.length} files · Created {new Date(verified.createdAt).toLocaleString()}</p><p>Original VM identity: {verified.vmId}</p>{Boolean(verified.metadata?.networks?.length)&&<p>Required networks: {verified.metadata?.networks?.map(network=>[network.parentVnet?.definition.name,network.definition?.name].filter(Boolean).join(' / ')).join(', ')}. Original definitions are recorded in the manifest and must already exist before restore.</p>}{exists&&<p>This VM identity already exists. Verification is available; restore will not overwrite it.</p>}{!id&&<button className="primary" disabled={busy||exists} onClick={()=>void act('restore')}><RotateCcw size={16} aria-hidden="true"/>Restore stopped VM</button>}</div></div>}
  <details className="portal-help"><summary>Backup and restore limits</summary><p>Use a new folder outside VM storage, preferably on another device. Keep the complete folder, including its manifest. Restore preserves the original VM identity and refuses existing VMs or missing network dependencies. Detach independent disks and NIC resources before direct-QEMU backup. Libvirt backup supports only the managed BIOS configuration described in the backup guide. Use only backups you trust, and test restoration before depending on a backup.</p></details>
 </section>;
}
