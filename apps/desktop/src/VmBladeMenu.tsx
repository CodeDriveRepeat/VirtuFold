import {useState} from 'react';
import {Monitor,Network,HardDrive,Disc3,Settings,Workflow,PanelTop,Computer,ExternalLink,ScreenShare,Search} from 'lucide-react';
export function VmBladeMenu({section,select,managed,running,consoleAvailable,rdpAvailable,connect}:{section:string;select:(name:string)=>void;managed:boolean;running:boolean;consoleAvailable:boolean;rdpAvailable:boolean;connect:(action:string)=>void}){
 const [query,setQuery]=useState('');
 const matches=(name:string)=>name.toLowerCase().includes(query.toLowerCase());
 const item=(name:string,label:string,Icon:typeof Monitor)=>matches(label)&&<button className="blade-menu-item" aria-current={section===name?'page':undefined} onClick={()=>select(name)}><Icon aria-hidden="true" size={16}/><span>{label}</span></button>;
 const action=(label:string,Icon:typeof Monitor,operation:string)=>matches(label)&&<button className="blade-menu-item" disabled={!running} title={running?label:'Start the VM to connect'} onClick={()=>connect(operation)}><Icon aria-hidden="true" size={16}/><span>{label}</span></button>;
 return <>
  <label className="blade-menu-search"><Search aria-hidden="true" size={14}/><input aria-label="Search VM menu" placeholder="Search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  {item('Overview','Overview',Monitor)}
  {managed&&item('Resource visualizer','Resource visualizer',Workflow)}
  <details open className="blade-menu-group"><summary>Connect</summary>
   {item('Connect','Connect',ScreenShare)}
   {consoleAvailable&&action('Open console',PanelTop,'console')}
   {consoleAvailable&&action('Open desktop',ExternalLink,'console')}
   {rdpAvailable&&action('Enhanced session',Computer,'rdp')}
  </details>
  {managed&&<>
   <details open className="blade-menu-group"><summary>Networking</summary>{item('Networking','Network settings',Network)}</details>
   <details open className="blade-menu-group"><summary>Settings</summary>
    {item('Disks','Disks',HardDrive)}
    {item('Snapshots','Snapshots',HardDrive)}
    {item('Backups','Backups',HardDrive)}
    {item('Installation media','Installation media',Disc3)}
    {item('Operating system','Operating system',Computer)}
    {item('Configuration','Configuration',Settings)}
   </details>
  </>}
 </>;
}
