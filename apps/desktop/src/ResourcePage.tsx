import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Boxes,Monitor,X} from 'lucide-react';

export function ResourcePage({title,trail,back,commands,menu,children,testId,kind='Local workstation resource',busy=false}:{title:string;trail:string;back:()=>void;commands?:ReactNode;menu?:ReactNode;children:ReactNode;testId?:string;kind?:string;busy?:boolean}){
 const Icon=kind==='Virtual machine'?Monitor:Boxes;
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus();},[title]);
 return <section className="resource-page" data-testid={testId}>
  <nav aria-label="Resource breadcrumb" className="resource-crumb"><button disabled={busy} onClick={back}>{trail}</button><span aria-hidden="true"> / </span><span aria-current="page">{title}</span></nav>
  <header className="blade-heading"><Icon aria-hidden="true" size={30}/><div><h1 ref={heading} tabIndex={-1}>{title}</h1><small>{kind}</small></div><button aria-label="Close resource blade" disabled={busy} onClick={back}><X aria-hidden="true" size={18}/></button></header>
  {commands&&<div className="command-bar" aria-label={`${title} commands`}>{commands}</div>}
  <div className={menu?'resource-body':'resource-content'}>{menu&&<nav className="resource-menu" aria-label={`${title} sections`}>{menu}</nav>}<div className="resource-content">{children}</div></div>
 </section>;
}

export function Essentials({values}:{values:[string,ReactNode][]}){
 return <dl className="essentials">{values.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value??'Unknown'}</dd></div>)}</dl>;
}

export function ResourceCollection({title,items,create,canCreate,refresh,initialView}:{title:string;items:{id:string;name:string;values:[string,ReactNode][];details:ReactNode;commands?:ReactNode}[];create:(open:(id:string)=>void)=>ReactNode;canCreate:boolean;refresh:()=>void;initialView?:string}){
 const [dirty,setDirty]=useState(false);
 const [view,setView]=useState(initialView??'list'),[query,setQuery]=useState(''),[selected,setSelected]=useState('');
 const testId=title==='Subnets'?'subnet':title==='Virtual networks'?'vnet':'managed-disk';
 const current=items.find(item=>item.id===view),chosen=items.find(item=>item.id===selected);
 const visible=items.filter(item=>[item.name,...item.values.map(([,value])=>typeof value==='string'?value:'')].join(' ').toLowerCase().includes(query.toLowerCase()));
 if(view==='create')return <ResourcePage title={`Create ${title.toLowerCase()}`} trail={title} back={()=>{if(!dirty||confirm('Leave this create setup? Unsaved values will be discarded.'))setView('list');}}><div onChangeCapture={()=>setDirty(true)}>{create(id=>{setDirty(false);setView(id);})}</div></ResourcePage>;
 if(view!=='list')return <ResourcePage testId={current?testId:undefined} title={current?.name??view} trail={title} back={()=>setView('list')} commands={<>{current?.commands}<button onClick={refresh}>Refresh</button></>}><Essentials values={current?.values??[]}/>{current?.details??<p role="status">Resource no longer appears in inventory. Return to the list or refresh.</p>}</ResourcePage>;
 return <section><h1>{title}</h1><div className="command-bar" aria-label={`${title} commands`}><button className="primary" disabled={!canCreate} onClick={()=>setView('create')}>Create</button><button onClick={refresh}>Refresh</button>{chosen?.commands}</div><label className="collection-filter">Filter for any field<input value={query} onChange={e=>{setQuery(e.target.value);setSelected('');}} placeholder="Filter for any field..."/></label><div className="resource-table-wrap"><table className="resource-table"><thead><tr><th>Select</th><th>Name</th>{(items[0]?.values??[]).map(([label])=><th key={label}>{label}</th>)}</tr></thead><tbody>{visible.map(item=><tr key={item.id} data-testid={testId} aria-selected={selected===item.id}><td><input type="radio" name={title+'-selection'} aria-label={`Select ${item.name}`} checked={selected===item.id} onChange={()=>setSelected(item.id)}/></td><td><button className="resource-link" onClick={()=>setView(item.id)}>{item.name}</button></td>{item.values.map(([label,value])=><td key={label}>{value}</td>)}</tr>)}</tbody></table></div>{!visible.length&&<p role="status">{items.length?'No resources match these filters.':'No resources yet.'}</p>}</section>;
}
