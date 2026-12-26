import {useEffect,useState} from 'react';
import {VmPortability} from './VmPortability';
import {apiFetch} from './local';
export function VmExport({id,stopped,busyChanged}:{id:string;stopped:boolean;busyChanged?:(busy:boolean)=>void}){
 const [busy,setBusy]=useState(false);useEffect(()=>{busyChanged?.(busy);return()=>busyChanged?.(false);},[busy,busyChanged]);
 async function exportDisk(data:{destination:string;format:string}){setBusy(true);try{const session=await apiFetch('/api/session');if(!session.ok)throw Error('Could not open the owner session');const {token}=await session.json();const response=await apiFetch('/api/persistent-vms/'+id+'/export-disk',{method:'POST',headers:{'Content-Type':'application/json','X-VirtuFold-Token':token},body:JSON.stringify(data)}),result=await response.json();if(!response.ok)throw Error(result.error||'Disk export failed');if(result.verified!==true)throw Error('The server did not confirm export verification. Inspect the destination before retrying.');return result;}finally{setBusy(false);}}
 return <VmPortability stopped={stopped} exportDisk={exportDisk}/>;
}
