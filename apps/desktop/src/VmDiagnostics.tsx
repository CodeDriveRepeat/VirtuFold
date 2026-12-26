import {useEffect,useState} from 'react';
import {apiFetch} from './local';

type Check={id:string;label:string;status:'ready'|'attention'|'unverified';detail:string;nextStep:string};
type Report={checkedAt:string;checks:Check[];networks:{checks:Check[]}};
const state={ready:'Observed',attention:'Needs attention',unverified:'Not verified'};
export function VmDiagnostics({vmId}:{vmId?:string}){
 const [report,setReport]=useState<Report>(),[busy,setBusy]=useState(true),[error,setError]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setBusy(true);setError(false);setReport(undefined);
  void (async()=>{try{
   const response=await apiFetch('/api/host/diagnostics'+(vmId?'?vm='+encodeURIComponent(vmId):''),{signal:controller.signal});
   if(!response.ok)throw Error('Unavailable');
   const result=await response.json() as Report;
   if(!Array.isArray(result.checks)||!Array.isArray(result.networks?.checks))throw Error('Invalid report');
   if(!controller.signal.aborted)setReport(result);
  }catch{if(!controller.signal.aborted)setError(true);}finally{if(!controller.signal.aborted)setBusy(false);}})();
  return()=>controller.abort();
 },[vmId,revision]);
 function rows(checks:Check[]){return <ul>{checks.map(check=><li key={check.id}><h4>{check.label} · {state[check.status]??'Not verified'}</h4><p>{check.detail}</p><p><strong>Next step:</strong> {check.nextStep}</p></li>)}</ul>;}
 return <section className="dashboard-card" aria-label="VM diagnostics">
  <header className="dashboard-card-header"><div><h2>{vmId?'VM network diagnostics':'Host and VM readiness'}</h2><p>Read-only checks from the current host inventory. No settings are changed.</p></div><button disabled={busy} onClick={()=>setRevision(value=>value+1)}>{busy?'Checking readiness…':'Refresh diagnostics'}</button></header>
  {busy&&<p role="status">Reading host prerequisites and VM network configuration…</p>}
  {error&&<p role="alert">Diagnostics could not read this host. Check that the local manager and selected backend are available, then refresh. The VM state is not known from this failure.</p>}
  {report&&<><p>Checked {new Date(report.checkedAt).toLocaleTimeString()}. Observed configuration is not proof of a booted guest or working connection.</p>{!vmId&&<><h3>Host prerequisites</h3>{rows(report.checks)}</>}<h3>VM networking</h3>{rows(report.networks.checks)}</>}
 </section>;
}
