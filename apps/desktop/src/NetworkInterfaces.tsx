import type {Host,Run} from './Host';
export function NetworkInterfaces({host,run,busy}:{host:Host;run:Run;busy:boolean}){
 const resources=host.networkInterfaces??[],unknown=host.machines.some(vm=>vm.state==='unknown');
 const stopped=host.machines.filter(vm=>vm.managed&&vm.state==='shut off');
 const networks=host.networks;
 const fields=(resource?:{name:string;model:string;network:string})=><>
  <label>NIC name<input name="name" defaultValue={resource?.name??''} pattern="[A-Za-z][A-Za-z0-9_\-]{0,62}" required /></label>
  <label>NIC model<select aria-label="NIC model" name="model" defaultValue={resource?.model??'e1000e'}>{['e1000e','virtio-net-pci','rtl8139'].map(model=><option key={model}>{model}</option>)}</select></label>
  <label>NIC network<select aria-label="NIC network" name="network" required defaultValue={resource?.network??''}><option value="">Choose connectivity explicitly</option>{resource&&!networks.some(n=>n.id===resource.network)&&<option value={resource.network}>{resource.network} (missing)</option>}{networks.map(network=><option key={network.id} value={network.id}>{network.label||network.name}</option>)}</select></label>
 </>;
 return <section className="host-resources"><h1>Network interfaces</h1>
  <p>Create reusable NICs before attaching them to a stopped VM. Each NIC keeps its MAC and network selection, can belong to one VM, and survives VM deletion. Detach it before changing its settings. Live hot-plug is not implemented.</p>
  {unknown&&<p role="alert">VM ownership is unresolved. NIC attachment, editing and removal are blocked until those VMs are reconciled.</p>}
  <fieldset disabled={busy}><legend>Create a NIC</legend><form onSubmit={event=>{event.preventDefault();void run('nic',Object.fromEntries(new FormData(event.currentTarget)));}}>{fields()}<button>Create network interface</button></form></fieldset>
  {!resources.length&&<p>No independent NIC resources yet. VM-owned NICs can still be edited in VM hardware settings.</p>}
  {resources.map(resource=><article key={resource.id} data-testid="nic-resource"><h2>{resource.name}</h2><p>{resource.model} · {resource.mac} · {networks.find(n=>n.id===resource.network)?.label||resource.network}</p>
   {resource.attachments.length?<p>Attached to {resource.attachments.map(vm=>vm.name+' ('+vm.state+')').join(', ')}</p>:<p>{unknown?'Attachment ownership unresolved':'Detached'}</p>}
   <fieldset disabled={busy||unknown}>
    {resource.attachments.map(vm=><button key={vm.id} disabled={vm.state!=='shut off'} onClick={()=>void run('detach-nic',{id:vm.id,nicId:resource.id})}>Detach from {vm.name}</button>)}
    {!resource.attachments.length&&<><form onSubmit={event=>{event.preventDefault();void run('attach-nic',{id:new FormData(event.currentTarget).get('id'),nicId:resource.id});}}><label>Stopped VM<select aria-label="Stopped VM" name="id" defaultValue="" required><option value="">Choose a stopped VM</option>{stopped.map(vm=><option key={vm.id} value={vm.id}>{vm.name}</option>)}</select></label><button disabled={!stopped.length}>Attach NIC</button></form>
     <details key={resource.id+resource.name+resource.model+resource.network}><summary>Edit detached NIC</summary><form onSubmit={event=>{event.preventDefault();void run('update-nic',{...Object.fromEntries(new FormData(event.currentTarget)),nicId:resource.id});}}>{fields(resource)}<button>Save network interface</button></form></details>
     <button onClick={()=>{if(confirm('Delete detached NIC resource '+resource.name+'? VM disks and networks are retained.'))void run('remove-nic',{nicId:resource.id});}}>Delete NIC</button>
    </>}
   </fieldset>
  </article>)}
 </section>;
}
