import {useEffect,useRef,useState} from 'react';
import {apiFetch} from './local';
import {OsLibrary} from './OsLibrary';
type Image={file:string;name:string};
export function IsoChooser({value,change,example,images=[],label='Installer ISO',downloads=true}:{value:string;change:(file:string)=>void;example?:string;images?:Image[];label?:string;downloads?:boolean}){
 const lifetime=useRef<AbortController|null>(null);
 const [snapshot,setSnapshot]=useState<{browse:{available:boolean;reason:string};files:Image[]}>({browse:{available:false,reason:'Checking host file-dialog capability...'},files:[]});
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[showDownloads,setShowDownloads]=useState(false);
 useEffect(()=>{const controller=new AbortController();lifetime.current=controller;void apiFetch('/api/iso-chooser',{signal:controller.signal}).then(async response=>{if(!response.ok)throw Error((await response.json()).error);const body=await response.json();if(!controller.signal.aborted&&body.browse&&Array.isArray(body.files))setSnapshot(body);}).catch(error=>{if(!controller.signal.aborted)setError(String(error));});return()=>controller.abort();},[]);
 async function select(browse:boolean,file=value){
  if(busy)return;setBusy(true);setError('');
  const signal=lifetime.current?.signal;
  try{const session=await apiFetch('/api/session',{signal});if(!session.ok)throw Error('Could not open local session');const {token}=await session.json();const response=await apiFetch('/api/iso-chooser/'+(browse?'browse':'remember'),{method:'POST',signal,headers:{'X-VirtuFold-Token':token,'Content-Type':'application/json'},body:JSON.stringify(browse?{}:{file})});const body=await response.json();if(!response.ok)throw Error(body.error);if(body.file&&!signal?.aborted){change(body.file);setSnapshot(previous=>({...previous,files:[...previous.files.filter(item=>item.file!==body.file),body]}));}}
  catch(error){if(!signal?.aborted)setError(error instanceof Error?error.message:String(error));}finally{if(!signal?.aborted)setBusy(false);}
 }
 const reusable=[...new Map([...snapshot.files,...images].map(image=>[image.file,image])).values()];
 return <div className="iso-chooser"><label>{label}<input name="iso" value={value} required placeholder={example||'%USERPROFILE%\\Downloads\\installer.iso'} onChange={e=>change(e.target.value)}/></label><div className="command-bar"><button type="button" disabled={busy||!snapshot.browse.available} onClick={()=>void select(true)}>Browse</button>{downloads&&<button type="button" onClick={()=>setShowDownloads(!showDownloads)} aria-expanded={showDownloads}>Download</button>}<button type="button" disabled={busy||!value} onClick={()=>void select(false)}>Add to reusable ISOs</button></div><p>{snapshot.browse.reason} Files are selected on the service host. Cancelling Browse keeps the current selection.</p><label>Use existing ISO<select value="" onChange={e=>{if(e.target.value)void select(false,e.target.value);}}><option value="">Choose a reusable ISO</option>{reusable.map(image=><option key={image.file} value={image.file}>{image.name}</option>)}</select></label>{busy&&<p role="status">Waiting for the host ISO chooser...</p>}{error&&<p role="alert">{error}</p>}{showDownloads&&<OsLibrary useIso={file=>{change(file);setShowDownloads(false);}}/>}</div>;
}
