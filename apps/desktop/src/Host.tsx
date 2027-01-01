import {HostProtection,LinuxLan,Vlans,type Attachment} from './HostNetworkOptions';
import { useState } from "react";
import {ResourceCollection} from "./ResourcePage";
import {networkConnections,PreparedBridges} from "./DirectNetworks";
import contracts from "../scripts/capabilities.json";
export type Capabilities = typeof contracts.libvirt;

export type Host = {
  lanAttachments?:Attachment[];
  capacity?: import("./HostCapacity").Capacity;
  networkInterfaces?: {id:string;name:string;model:string;network:string;mac:string;attachments:{id:string;name:string;state:string}[]}[];
  capabilities?: Capabilities;
  direct?: boolean;
  bridgePrerequisites?: {available:boolean;reason:string;adapters:{id:string;name:string;available:boolean;reason:string;bridge?:string;uplinks:string[]}[]};
  platform?: string;
  isoExample?: string;
  rdpClient?: {available:boolean;reason:string};
  nativeTpm?: {available:boolean;reason:string};
  guestRequirements?: {windows11:{available:boolean;reason:string;secureBoot?:boolean;accelerators?:string[];controller?:string}};
  firmware?: {available:boolean;reason:string};
  networkModes?: string[];
  accelerators?: {id:string;available:boolean;reason:string}[];
  vnets?: {id:string;name:string;cidr:string}[];
  subnets?: {id:string;vnetId:string;name:string;cidr:string;networkId:string;networkName:string;mode:string;nic:string;active:boolean;managed:boolean;state?:string;deleting?:boolean;ranges:{cidr:string;gateway:string;dhcp:string}[]}[];
  machines: {
    id: string;
    name: string;
    managed: boolean;
    cpu: number;
    ram: number;
    state: string;
    networks: string[];
    hardware?: {nics:{id?:string;resourceId?:string;mac?:string;model?:string;network:string}[]};
  }[];
  disks: { vm: string; target: string; kind: string; file: string }[];
  volumes: { name: string; file: string; managed: boolean; size: number }[];
  networks: {
    state?: string;
    label?: string;
    id: string;
    name: string;
    active: boolean;
    managed: boolean;
    mode: string;
    vlanTags?:string[];
    nic: string;
    ranges: { cidr: string; gateway: string; dhcp: string }[];
  }[];
  nics: string[];
};
export type Run = (action: string, data: object) => Promise<unknown>;
function identity(result:unknown,key='id'){return result&&typeof result==='object'&&key in result?String((result as Record<string,unknown>)[key]):null;}
export function Networks({host,run,subnets,refresh=()=>{},initialView,onOpenSubnet}:{host:Host;run:Run;subnets:boolean;refresh?:()=>void;initialView?:string;onOpenSubnet?:(id:string)=>void}){
 const [mode,setMode]=useState('internal');
 const allowed=host.capabilities?.operations.host??[],vnets=host.vnets??[],children=host.subnets??[];
 const remove=(action:string,id:string,name:string)=>{if(confirm(`Remove ${name}? Attached resources must be detached first.`))void run(action,{id});};
 const subnetItems=children.map(child=>({id:child.id,name:child.name,values:[['Parent VNet',vnets.find(v=>v.id===child.vnetId)?.name??child.vnetId],['Address space',child.cidr],['Mode',child.mode],['State',child.deleting?'Removal pending':!child.managed?'Recovery required':child.state??(child.active?'Active':'Inactive')]] as [string,string][],commands:<button disabled={!allowed.includes('remove-subnet')||(!child.managed&&!child.deleting)||host.machines.some(vm=>vm.networks.includes(child.networkId))} onClick={()=>remove('remove-subnet',child.id,child.name)}>{child.deleting?'Resume removal':'Remove subnet'}</button>,details:<><p>Attachment network: {child.networkName}</p>{child.ranges.map(range=><p key={range.cidr}>Gateway: {range.gateway} · DHCP: {range.dhcp}</p>)}<p>{networkConnections(host,child.networkId)}</p><p>{host.direct?'Isolated subnets need static addresses. Shared NAT provides DHCP, DNS and outbound Internet; separate subnets are not automatically routed.':'Connectivity follows the host libvirt network configuration.'}</p></>}));
 const vnetItems=vnets.map(vnet=>({id:vnet.id,name:vnet.name,values:[['Address space',vnet.cidr],['Subnets',String(children.filter(c=>c.vnetId===vnet.id).length)],['Ownership','Managed by VirtuFold']] as [string,string][],commands:<button disabled={!allowed.includes('remove-vnet')||children.some(c=>c.vnetId===vnet.id)} onClick={()=>remove('remove-vnet',vnet.id,vnet.name)}>Remove VNet</button>,details:<><p>A VNet groups address space. Routes between subnets are not created automatically.</p>{children.filter(c=>c.vnetId===vnet.id).map(c=><p key={c.id}><button onClick={()=>onOpenSubnet?.(c.id)}>{c.name}</button> · {c.cidr} · {c.mode}</p>)}</>}));
 return <>
  <ResourceCollection title={subnets?'Subnets':'Virtual networks'} items={subnets?subnetItems:vnetItems} initialView={initialView} canCreate={allowed.includes(subnets?'subnet':'vnet')} refresh={refresh} create={open=><form className="resource-create" onSubmit={async e=>{e.preventDefault();const result=await run(subnets?'subnet':'vnet',Object.fromEntries(new FormData(e.currentTarget)));const id=identity(result);if(id)open(id);}}>
   {subnets?<><label>Parent VNet<select name="vnetId" aria-label="Parent VNet" required defaultValue=""><option value="">Choose a VNet</option>{vnets.map(v=><option key={v.id} value={v.id}>{v.name} · {v.cidr}</option>)}</select></label><label>Subnet name<input name="name" required/></label><label>Subnet (CIDR)<input name="cidr" placeholder="10.40.1.0/24" required/></label><label>Subnet mode<select name="mode" aria-label="Subnet mode" value={mode} onChange={e=>setMode(e.target.value)}><option value="internal">{host.direct?'Isolated - guests in this subnet':'Internal - guests and host only'}</option><option value="nat">Internet · shared NAT / DHCP</option></select></label>{mode==='nat'&&!host.direct&&<label>Outbound NIC<select name="nic" aria-label="Outbound NIC"><option value="">Host routing table</option>{host.nics.map(n=><option key={n}>{n}</option>)}</select></label>}<p>The subnet must fit within its VNet without overlap. {host.direct?'Shared NAT needs /27 or larger and provides 16 DHCP leases. Isolated networks need static guest addresses. No inter-subnet routing is created.':'Internal and NAT use libvirt networking.'}</p></>:<><label>VNet name<input name="name" required/></label><label>VNet address space (CIDR)<input name="cidr" placeholder="10.40.0.0/16" required/></label><p>A VNet groups address space; creating it does not create routes or guest connectivity.</p></>}
   <button className="primary" disabled={subnets&&!vnets.length}>{subnets?'Create subnet':'Create VNet'}</button>
  </form>}/>
  {!subnets&&<><Vlans host={host} run={run}/><HostProtection/></>}
  {!subnets&&!host.direct&&allowed.includes('network')&&<LinuxLan choices={host.lanAttachments??[]} run={run}/>}
  {!subnets&&host.direct&&<details><summary>Prepared Windows TAP bridges</summary><PreparedBridges host={host} run={run} busy={false}/></details>}
  <details><summary>Host networks</summary><p>Observed networks remain visible. A host network is not automatically owned by VirtuFold.</p><table className="resource-table"><thead><tr><th>Network</th><th>Mode</th><th>Connection</th><th>Gateway / DHCP</th><th>Ownership</th><th>Action</th></tr></thead><tbody>{host.networks.map(n=><tr key={n.id} data-testid={n.managed?'managed-network':undefined}><td>{n.label||n.name}</td><td>{n.mode}</td><td>{n.nic}{n.vlanTags?.length?' · VLAN '+n.vlanTags.join(', '):''}</td><td>{n.ranges.map(r=>r.gateway+' / '+r.dhcp).join(', ')}</td><td>{n.managed?'Managed by VirtuFold':'Not managed by VirtuFold'}</td><td>{n.managed&&!children.some(c=>c.networkId===n.id)&&<button disabled={!allowed.includes('remove-network')||host.machines.some(vm=>vm.networks.includes(n.id))} onClick={()=>remove('remove-network',n.id,n.label||n.name)}>Remove network</button>}</td></tr>)}</tbody></table></details>
 </>;
}
export function DataDisks({host,run,refresh=()=>{}}:{host:Host;run:Run;refresh?:()=>void}){
 const allowed=host.capabilities?.operations.host??[],stopped=host.machines.filter(vm=>vm.managed&&vm.state==='shut off');
 const items=host.volumes.filter(v=>!v.name.toLowerCase().endsWith('.iso')).map(volume=>{
  const attachments=host.disks.filter(d=>d.file===volume.file),owner=stopped.find(vm=>vm.name===attachments[0]?.vm),attached=attachments.length>0;
  return {id:volume.name,name:volume.name,values:[['Capacity',`${(volume.size/2**30).toFixed(2)} GiB`],['Attached VM',attachments.map(d=>d.vm).join(', ')||'Detached'],['Ownership',volume.managed?'Independent - managed by VirtuFold':'VM-owned or unmanaged']] as [string,string][],commands:volume.managed?<><button disabled={attached||!allowed.includes('remove-disk')} onClick={()=>{if(confirm('Permanently delete '+volume.name+'? This cannot be undone.'))void run('remove-disk',{name:volume.name});}}>Delete disk</button>{attached&&<button disabled={!owner||attachments.length!==1||!allowed.includes('detach')} onClick={()=>{if(confirm('Detach disk from '+owner?.name+'? The disk file is retained.'))void run('detach',{name:volume.name,id:owner?.id});}}>Detach disk</button>}</>:undefined,details:<><p>{volume.file}</p><p>{volume.managed?'This independent data disk survives VM deletion. Attach and detach require a stopped managed VM.':'Observed storage. VirtuFold does not offer independent-disk removal for this file.'}</p>{volume.managed&&!attached&&<form onSubmit={e=>{e.preventDefault();void run('attach',{name:volume.name,id:new FormData(e.currentTarget).get('id')});}}><label>Target VM<select name="id" required defaultValue=""><option value="">Choose stopped VM</option>{stopped.map(vm=><option key={vm.id} value={vm.id}>{vm.name}</option>)}</select></label><button disabled={!stopped.length||!allowed.includes('attach')}>Attach disk</button></form>}</>};
 });
 return <ResourceCollection title="Data disks" items={items} refresh={refresh} canCreate={allowed.includes('disk')} create={open=><form onSubmit={async e=>{e.preventDefault();const result=await run('disk',{size:Number(new FormData(e.currentTarget).get('size'))});const name=identity(result,'name');if(name)open(name);}}><p>Create an unattached sparse QCOW2 data disk. Independent disks survive VM deletion.</p><label>Capacity (GiB)<input name="size" type="number" min="1" max="512" defaultValue="8" required/></label><button className="primary">Create data disk</button></form>}/>;
}
