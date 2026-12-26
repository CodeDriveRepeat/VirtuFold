import {useEffect,useState} from 'react';
import {VmProtection,type BackupSchedule} from './VmProtection';
import {apiFetch} from './local';
export function VmSchedules({vmId}:{vmId:string}){
 const [schedules,setSchedules]=useState<BackupSchedule[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 async function reload(signal?:AbortSignal){const response=await apiFetch('/api/backup-schedules',{signal}),data=await response.json();if(!response.ok)throw Error(data.error||'Backup schedules could not be read');if(!signal?.aborted)setSchedules(Array.isArray(data.schedules)?data.schedules:[]);}
 useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');void reload(controller.signal).catch(reason=>{if(!controller.signal.aborted)setError(String(reason));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[vmId]);
 async function change(url:string,data:object){const session=await apiFetch('/api/session');if(!session.ok)throw Error('Could not open the owner session');const {token}=await session.json();const response=await apiFetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-VirtuFold-Token':token},body:JSON.stringify(data)}),result=await response.json();if(!response.ok)throw Error(result.error||'Schedule change failed');await reload();}
 return <>{loading?<p role="status">Loading backup schedules…</p>:<VmProtection key={vmId} vmId={vmId} schedules={schedules} save={data=>change('/api/backup-schedules',data)} remove={id=>change('/api/backup-schedules/'+id+'/remove',{})}/>}<button onClick={()=>void reload().then(()=>setError('')).catch(reason=>setError(String(reason)))}>Refresh schedules</button>{error&&<p role="alert">{error}</p>}</>;
}
