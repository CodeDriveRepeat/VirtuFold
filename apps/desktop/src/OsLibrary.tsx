import {useEffect,useRef,useState} from 'react';
import {apiFetch} from './local';
type Release={id:string;name:string;version?:string;arch?:string;error?:string;size?:number|null};
type Download={id:string;name:string;version:string;filename:string;status:string;bytes:number;total:number|null;file?:string;error?:string};
type Snapshot={directory:string;downloads:Download[]};
async function request<T>(url:string,options:RequestInit={}):Promise<T>{
 const response=await apiFetch(url,options),body=await response.json();if(!response.ok)throw Error(body.error||'ISO library request failed');return body;
}
export function OsLibrary({useIso}:{useIso:(file:string)=>void}){
 const [snapshot,setSnapshot]=useState<Snapshot>({directory:'',downloads:[]});
 const [releases,setReleases]=useState<Release[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState('');
 const lifetime=useRef<AbortController|null>(null);
 useEffect(()=>{
  const controller=new AbortController();lifetime.current=controller;let timer:ReturnType<typeof setTimeout>;
  async function poll(){try{const next=await request<Snapshot>('/api/os-library',{signal:controller.signal});if(!controller.signal.aborted)setSnapshot(next);}catch(error){if(!controller.signal.aborted)setError(String(error instanceof Error?error.message:error));}finally{if(!controller.signal.aborted)timer=setTimeout(poll,1500);}}
  void poll();return()=>{controller.abort();clearTimeout(timer);};
 },[]);
 async function catalog(){
  if(busy)return;setBusy('catalog');setError('');
  try{const body=await request<{releases:Release[]}>('/api/os-library/catalog',{signal:lifetime.current?.signal});if(!lifetime.current?.signal.aborted)setReleases(body.releases);}
  catch(error){if(!lifetime.current?.signal.aborted)setError(error instanceof Error?error.message:String(error));}
  finally{if(!lifetime.current?.signal.aborted)setBusy('');}
 }
 async function mutate(id:string,cancel=false){
  if(busy)return;setBusy(id);setError('');
  try{
   const signal=lifetime.current?.signal;
   const {token}=await request<{token:string}>('/api/session',{signal});
   await request(cancel?`/api/os-library/${id}/cancel`:'/api/os-library/download',{method:'POST',signal,headers:{'Content-Type':'application/json','X-VirtuFold-Token':token},body:JSON.stringify({id})});
   const next=await request<Snapshot>('/api/os-library',{signal});if(!signal?.aborted)setSnapshot(next);
  }catch(error){if(!lifetime.current?.signal.aborted)setError(error instanceof Error?error.message:String(error));}
  finally{if(!lifetime.current?.signal.aborted)setBusy('');}
 }
 return <section className="os-library" aria-label="Download operating systems">
  <h2>Download operating systems</h2>
  <p>Discover the latest stable x86-64 installer images. Downloads start only when selected. Each ISO must match its release SHA-256 checksum before it can be used. This verifies download integrity; it does not verify a detached release signature.</p>
  <p>Download folder: {snapshot.directory||'The service host’s Downloads/VirtuFold/ISOs folder'}</p>
  {error&&<p role="alert">{error}</p>}
  <button disabled={Boolean(busy)} onClick={()=>void catalog()}>{busy==='catalog'?'Checking releases…':'Find latest releases'}</button>
  {releases.map(release=><div key={release.id} className="os-release"><h3>{release.name}{release.version?' '+release.version:''}</h3>{release.error?<p role="alert">{release.error}</p>:<><p>{release.arch}{release.size?` · ${(release.size/2**30).toFixed(1)} GiB`:''}</p><button disabled={Boolean(busy)||snapshot.downloads.some(d=>d.name===release.name&&['downloading','verifying'].includes(d.status))} onClick={()=>void mutate(release.id)}>Download {release.name}</button></>}</div>)}
  <h3>Downloads</h3>
  {!snapshot.downloads.length&&<p>No downloaded installers yet.</p>}
  {snapshot.downloads.map(download=><article key={download.id}><b>{download.name} {download.version}</b><p>{download.filename} · {download.status} · {(download.bytes/2**30).toFixed(2)} GiB{download.total?` / ${(download.total/2**30).toFixed(2)} GiB`:''}</p>
   {['downloading','verifying'].includes(download.status)&&<><progress aria-label={`${download.name} download progress`} value={download.total?download.bytes:undefined} max={download.total??undefined}/><button disabled={Boolean(busy)} onClick={()=>void mutate(download.id,true)}>Cancel {download.name} download</button></>}
   {download.error&&<p role="alert">{download.error}</p>}
   {download.status==='ready'&&download.file&&<button onClick={()=>useIso(download.file!)}>Use {download.name} ISO</button>}
  </article>)}
 </section>;
}
