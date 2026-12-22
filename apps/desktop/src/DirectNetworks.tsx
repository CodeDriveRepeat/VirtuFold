import type {Host,Run} from './Host';
export function networkConnections(host:Host,network:string){
 return host.machines.filter(vm=>vm.networks.includes(network)).map(vm=>{
  const nics=vm.hardware?.nics.flatMap((nic,index)=>nic.network===network?[{...nic,index}]:[])??[];
  return vm.name+' ('+vm.state+')'+(nics.length?' · '+nics.map(nic=>(host.networkInterfaces?.find(resource=>resource.id===nic.resourceId)?.name||'NIC '+(nic.index+1))+(nic.mac?' '+nic.mac:'')).join(', '):'');
 }).join(' · ')||'No attached VMs';
}
export function DirectNetworks({host,run,busy}:{host:Host;run:Run;busy:boolean}) {
 return <section className="host-resources"><h1>VM networks</h1>
  <p>Internet (NAT) is a separate user-mode network per VM. Create a VNet and a Shared NAT subnet on the Subnets page for a shared LAN with a gateway, DNS and 16 DHCP leases. Use a /27 or larger subnet. Select that subnet for each VM NIC in its hardware settings.</p>
  <p>Shared isolated networks connect VMs on this host through a supervised loopback TCP switch, with no DHCP, host IP or Internet gateway. Configure static guest addresses on the same subnet. Separate subnets are not automatically routed.</p>
  <p>Shared networks require QEMU's socket backend and local TCP sockets. Host socket restrictions can prevent startup; the QEMU error is shown without silently selecting another network. Local host processes can join these networks; isolation separates guest networks from external interfaces, not from the host.</p>
  <form onSubmit={e=>{e.preventDefault();void run('network',{name:new FormData(e.currentTarget).get('name'),mode:'isolated'});}}><label>Shared network name<input name="name" pattern="[A-Za-z][A-Za-z0-9_\-]{0,62}" required /></label><button disabled={busy || !host.capabilities?.operations.host.includes('network')}>Create isolated network</button></form>
  <PreparedBridges host={host} run={run} busy={busy}/>
  {host.networks.map(n=><div className="branch" key={n.id}><b>{n.label||n.name}</b><p>{n.mode} · {n.state}</p>{n.nic&&<p>Connection: {n.nic}</p>}<p>{networkConnections(host,n.name)}</p>{n.managed&&<button disabled={busy||host.machines.some(m=>m.networks.includes(n.name))} onClick={()=>{if(confirm('Remove empty network '+(n.label||n.name)+'?'))void run('remove-network',{id:n.id.replace('shared:','')});}}>Remove network</button>}</div>)}
  <p>Shared NAT does not provide inbound port publishing or a host-facing network adapter.</p>
 </section>;
}
export function PreparedBridges({host,run,busy}:{host:Host;run:Run;busy:boolean}){
 return <section className="host-resources"><h2>Prepared Windows TAP bridges</h2>
  <p>{host.bridgePrerequisites?.reason||'The host has not reported prepared Windows TAP bridge capabilities. Bridge creation is unavailable until its prerequisites can be verified.'}</p>
  <p>VirtuFold connects an existing dedicated TAP adapter to its shared VM switch. It does not install drivers, change host bindings, or delete host adapters. Configure the Windows bridge outside VirtuFold first. Bridged VMs use the external LAN's addressing; VNet CIDRs and shared NAT DHCP do not apply.</p>
  <fieldset disabled={busy||!host.bridgePrerequisites?.available||!host.capabilities?.operations.host.includes('network')}><legend>Connect a prepared bridge</legend><form onSubmit={event=>{event.preventDefault();const data=new FormData(event.currentTarget);void run('network',{name:data.get('name'),mode:'bridged',bridgeAdapterId:data.get('bridgeAdapterId')});}}>
   <label>Bridged network name<input name="name" pattern="[A-Za-z][A-Za-z0-9_\-]{0,62}" required /></label>
   <label>Dedicated TAP adapter<select aria-label="Dedicated TAP adapter" name="bridgeAdapterId" required defaultValue=""><option value="">Choose a verified bridge</option>{host.bridgePrerequisites?.adapters.map(adapter=><option key={adapter.id} value={adapter.id} disabled={!adapter.available}>{adapter.name}{adapter.available?' → '+adapter.uplinks.join(', '):' · unavailable'}</option>)}</select></label><button>Connect bridged network</button>
  </form></fieldset>
  {host.bridgePrerequisites?.adapters.filter(adapter=>!adapter.available).map(adapter=><p key={adapter.id}>{adapter.name}: {adapter.reason}</p>)}
 </section>;
}
