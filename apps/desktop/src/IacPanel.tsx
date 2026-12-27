import {useEffect,useRef,useState} from 'react';
import {apiFetch,localCredential} from './local';
type Change={address:string;actions:string[]};
type Job={id:string;action:string;status:string;log:string;error?:string;hasChanges?:boolean;changes?:Change[];outputs?:{name:string;actions:string[]}[]};
export async function iacRequest(route:string,body:Record<string,unknown>={}){
 const session=await apiFetch('/api/session');if(!session.ok)throw Error('Reopen VirtuFold from its application shortcut.');const {token}=await session.json();
 const response=await apiFetch('/api/iac/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-VirtuFold-Key':localCredential()||token,'X-VirtuFold-Token':token},body:JSON.stringify(body)});
 const data=await response.json();if(!response.ok)throw Error(data.error||'OpenTofu operation failed');return data;
}
export function IacPanel({workspace,refresh}:{workspace:string;refresh:()=>void}){
 const lastStatus=useRef<string|null>(null);
 const [job,setJob]=useState<Job|null>(null),[error,setError]=useState(''),[connectionError,setConnectionError]=useState(''),[sending,setSending]=useState(false);
 useEffect(()=>{let active=true;const check=async()=>{try{const body=await iacRequest('status',{workspace});if(active){if(lastStatus.current==='running'&&body.job?.status!=='running')refresh();lastStatus.current=body.job?.status??null;setJob(body.job??null);setConnectionError('');}}catch(e){if(active)setConnectionError(e instanceof Error?e.message:String(e));}};void check();const timer=setInterval(()=>void check(),1500);return()=>{active=false;clearInterval(timer);};},[workspace]);
 async function run(action:string){
  if(action==='apply'&&!confirm(job?.action==='destroy-plan'?'Delete the resources listed in this destroy plan? VM disk data will be permanently deleted. This cannot be undone.':'Apply exactly this reviewed plan? Replacements and deletions permanently remove the listed resources and their data.'))return;
  setSending(true);setError('');try{const body=await iacRequest('run',{workspace,action,...(action==='apply'?{planId:job?.id}:{})});lastStatus.current=body.job.status;setJob(body.job);}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setSending(false);}
 }
 const busy=sending||job?.status==='running',planned=job?.status==='succeeded'&&['plan','destroy-plan'].includes(job.action);
 return <section className="iac-panel" aria-label="OpenTofu workspace">
  <h3>OpenTofu</h3>
  <p>Preview changes before applying. Operations continue when this panel closes; keep VirtuFold running. State and recovery logs stay in this workspace. Scripts and providers run with your host account.</p>
  <div className="command-bar"><button disabled={busy} onClick={()=>void run('plan')}>Preview changes</button><button disabled={busy} onClick={()=>void run('destroy-plan')}>Preview teardown</button><button className="primary" disabled={busy||!planned||!job?.hasChanges} onClick={()=>void run('apply')}>{job?.action==='destroy-plan'?'Apply teardown plan':'Apply reviewed plan'}</button></div>
  {job&&<><p role="status">{job.action==='destroy-plan'?'Teardown preview':job.action==='plan'?'Change preview':'Apply'}: {job.status}{planned&&!job.hasChanges?' · No changes needed':''}</p>
   {job.changes&&<table><caption>Resource changes in the saved plan</caption><thead><tr><th scope="col">Resource</th><th scope="col">Action</th></tr></thead><tbody>{job.changes.map(row=><tr key={row.address}><td><code>{row.address}</code></td><td>{row.actions.join(' → ')}</td></tr>)}</tbody></table>}
   {!!job.outputs?.length&&<p>Outputs changing: {job.outputs.map(output=>output.name).join(', ')}</p>}
   {job.error&&<p role="alert">{job.error}</p>}
   <details><summary>Operation log and recovery</summary><pre className="iac-log">{job.log||'Waiting for OpenTofu…'}</pre><p>After a failure, inspect inventory and run Preview changes again. Retain your configuration, state and lock file. Never force-unlock a workspace while another command is active. Teardown deletes infrastructure; it does not restore guest disk contents. Use VM snapshots or backups for data recovery.</p></details>
  </>}{error&&<p role="alert">{error}</p>}{connectionError&&<p role="alert">{connectionError}</p>}
 </section>;
}
