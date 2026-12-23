import {useState} from 'react';
import {apiFetch} from './local';
type Reserve={memoryMiB:number;cpuThreads:number;diskGiB:number};
export type Capacity={checkedAt:string;error?:string;problems?:string[];reserve?:Reserve;cpu?:{total:number;assigned:number;budget:number};memory?:{totalBytes:number;availableBytes:number;assignedBytes:number;budgetBytes:number};storage?:{location:string;totalBytes:number;availableBytes:number;budgetBytes:number}|null};
const gib=(bytes:number)=>`${(bytes/2**30).toFixed(1)} GiB`;
export function HostCapacity({capacity,edit=false,refresh}:{capacity?:Capacity;edit?:boolean;refresh:()=>void}){
 const [message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 return <section className="dashboard-card host-capacity" aria-label="Host capacity">
  <header className="dashboard-card-header"><div><h2>Host capacity</h2><p>Available for deployment after host reserve and active VM commitments</p></div><button onClick={refresh}>Refresh capacity</button></header>
  {!capacity||capacity.error?<p role="alert">{capacity?.error??'Host capacity unavailable. Refresh to retry.'}</p>:<>
   <div className="capacity-grid">
    <div><h3>CPU</h3><strong>{capacity.cpu?.budget} logical CPUs</strong><p>{capacity.cpu?.total} total · {capacity.cpu?.assigned} assigned · {capacity.reserve?.cpuThreads} reserved</p></div>
    <div><h3>Memory</h3><strong>{gib(capacity.memory?.budgetBytes??0)}</strong><p>{gib(capacity.memory?.totalBytes??0)} total · {gib(capacity.memory?.availableBytes??0)} currently available</p><p>{capacity.reserve?.memoryMiB} MiB reserved for host</p></div>
    <div><h3>VM storage</h3><strong>{capacity.storage?gib(capacity.storage.budgetBytes):'Unavailable'}</strong><p>{capacity.storage?`${gib(capacity.storage.availableBytes)} free · ${capacity.reserve?.diskGiB} GiB reserved`: 'Storage checks must succeed before deployment.'}</p></div>
   </div>
   {capacity.problems?.map(problem=><p role="alert" key={problem}>{problem}</p>)}
   <small>Checked {new Date(capacity.checkedAt).toLocaleTimeString()}. Memory budgeting includes full configured RAM for active VMs. Checks run again before creation and startup.</small>
  </>}
  {edit&&<form key={JSON.stringify(capacity?.reserve)} className="reserve-form" onSubmit={async event=>{event.preventDefault();const data=new FormData(event.currentTarget);setBusy(true);setError('');setMessage('');try{const session=await apiFetch('/api/session');if(!session.ok)throw Error('Could not open local session.');const {token}=await session.json();const response=await apiFetch('/api/host/reserve',{method:'POST',headers:{'Content-Type':'application/json','X-VirtuFold-Token':token},body:JSON.stringify({memoryMiB:Number(data.get('memoryMiB')),cpuThreads:Number(data.get('cpuThreads')),diskGiB:Number(data.get('diskGiB'))})});const result=await response.json();if(!response.ok)throw Error(result.error);setMessage('Host reserve saved.');refresh();}catch(e){setError(String(e))}finally{setBusy(false)}}}>
   <h3>Minimum host reserve</h3><p>Keep headroom for the operating system and other applications. These admission limits do not reserve resources in the operating system.</p>
   <label>Host memory reserve (MiB)<input name="memoryMiB" type="number" min="512" max="1048576" required defaultValue={capacity?.reserve?.memoryMiB??2048}/></label>
   <label>Host CPU reserve (logical CPUs)<input name="cpuThreads" type="number" min="0" max="4096" required defaultValue={capacity?.reserve?.cpuThreads??0}/></label>
   <label>Host disk reserve (GiB)<input name="diskGiB" type="number" min="1" max="1048576" required defaultValue={capacity?.reserve?.diskGiB??5}/></label>
   <button className="primary" disabled={busy}>Save host reserve</button>{message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
  </form>}
 </section>;
}
