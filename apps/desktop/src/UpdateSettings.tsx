import {useEffect,useState} from 'react';
import {apiFetch} from './local';
type Status={supported:boolean;version:string|null;pending:boolean;rollbackAvailable:boolean;overlayApplicable?:boolean};
export function UpdateSettings(){
 const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState('');
 useEffect(()=>{let active=true;void (async()=>{try{const response=await apiFetch('/api/application/updates');const body=await response.json();if(!response.ok)throw Error(body.error||'Could not read application update status.');if(active)setStatus(body);}catch(error){if(active)setError(error instanceof Error?error.message:String(error));}})();return()=>{active=false;};},[]);
 return <section className="dashboard-card" aria-labelledby="application-updates-title"><h2 id="application-updates-title">Application updates and rollback</h2>
  {error&&<p className="portal-notice error-notice" role="alert">{error}</p>}
  {!status&&!error&&<p>Reading installed application status…</p>}
  {status?.supported?<><p>Application version: <strong>{status.version}</strong></p><p>{status.pending?'An interrupted update needs recovery. The installed launcher will return to the last committed version.':status.rollbackAvailable?'A previous application version is retained and available for rollback.':'The installed package is active. A managed update will retain this version for rollback.'}</p></>:status&&<p>Managed update rollback is available with a packaged VirtuFold installation. This source build does not contain an application update manifest.</p>}
  <p>Updates and rollback require stopped guests and a closed manager. VM backups remain separate from application rollback: reverting application files does not revert guest disks or settings.</p>
  <details className="portal-help"><summary>Apply a local update safely</summary><p>Use a matching release update bundle from a source you trust and verify its manifest digest. Quit this manager, then use the installed update tool to apply or roll back a version. A failed startup health check restores the previous application.</p><a href="https://github.com/CodeDriveRepeat/VirtuFold/blob/main/docs/user/backup-and-updates.md" target="_blank" rel="noreferrer">Backup, restore and update instructions</a></details>
 </section>;
}
