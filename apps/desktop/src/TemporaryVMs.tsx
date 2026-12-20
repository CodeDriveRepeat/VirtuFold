import { useEffect, useState } from 'react';
type Row={id:string;name:string};
export function TemporaryVMs(){
 const [rows,setRows]=useState<Row[]>([]),[networks,setNetworks]=useState<Row[]>([]),[disks,setDisks]=useState<Row[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function api(url:string,method='GET',data?:unknown){const session=await fetch('/api/session').then(r=>r.json());const response=await fetch(url,{method,headers:{'X-VirtuFold-Token':session.token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});const result=await response.json();if(!response.ok)throw Error(result.error);return result;}
 async function refresh(){setRows(await api('/api/temporary-vms'));setNetworks(await api('/api/resources/network'));setDisks(await api('/api/resources/disk'));}
 async function action(fn:()=>Promise<unknown>){setBusy(true);setError('');try{await fn();await refresh();}catch(e){setError(String(e));}finally{setBusy(false);}}
 useEffect(()=>{void action(refresh);},[]);
 return <section className="host-resources"><h2>Temporary Linux VMs</h2><p>Direct kernel boot · 1 vCPU · 256 MiB. Select a temporary isolated network and unattached disk. Removal powers off and deletes this temporary VM definition.</p><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void action(()=>api('/api/temporary-vms','POST',{kernel:f.get('kernel'),initrd:f.get('initrd'),serialPort:f.get('serialPort') ? Number(f.get('serialPort')) : null,network:f.get('network'),disk:f.get('disk')}));}}>
 {['kernel','initrd','serialPort'].map(key=><label key={key}>{key}<input name={key} aria-label={key} required={key!=='serialPort'} type={key==='serialPort'?'number':'text'}/></label>)}
 <label>Network<select name="network" aria-label="Attach network" required>{networks.map(r=><option value={r.id} key={r.id}>{r.name}</option>)}</select></label><label>Disk<select name="disk" aria-label="Attach disk" required>{disks.map(r=><option value={r.id} key={r.id}>{r.name}</option>)}</select></label><button disabled={busy}>Create temporary VM</button></form>
 {error&&<p role="alert">{error}</p>}<button disabled={busy} onClick={()=>action(refresh)}>Refresh temporary VMs</button>
 {rows.map(row=><div key={row.id} data-testid="temporary-vm"><b>{row.name}</b><button disabled={busy} onClick={()=>action(()=>api(`/api/vms/${row.id}/start`,'POST'))}>Start temporary VM</button><button disabled={busy} onClick={()=>{if(window.confirm(`Remove temporary VM ${row.name}?`))void action(()=>api(`/api/temporary-vms/${row.id}`,'DELETE'));}}>Remove temporary VM</button></div>)}
 </section>;
}
