// Inventory observations only: no ping, DNS, guest command or host mutation.
export function networkDiagnostics(inventory = {}, {vmId} = {}) {
 const checks=[];
 const add=(id,label,status,detail,nextStep)=>checks.push({id,label,status,detail,nextStep});
 const machines=Array.isArray(inventory.machines)?inventory.machines:[];
 const networks=Array.isArray(inventory.networks)?inventory.networks:[];
 const selected=vmId?machines.find(vm=>vm.id===vmId):undefined;
 if(vmId&&!selected){
  add('vm-selection','VM network selection','attention','This VM is absent from the current host inventory.','Refresh the VM list and choose the VM again.');
  return {checks};
 }
 const references=selected?[...new Set([...(selected.networks??[]),...(selected.hardware?.nics??[]).map(nic=>nic.network)])].filter(value=>value&&value!=='Offline'):null;
 if(selected&&!references.length)add('offline','VM network attachment','unverified','No connected network is recorded. The VM console can work without guest networking.','Keep the VM offline intentionally, or attach a network while the VM is stopped.');
 const observed=references?references.map(reference=>networks.find(network=>network.id===reference||network.name===reference)):networks.filter(network=>network.id!=='Offline');
 if(!vmId&&!observed.length)add('networks','VM networks','unverified','No network configuration is available in this inventory.','Create a VM network or refresh the host inventory.');
 observed.forEach((network,index)=>{
  const id='network-'+index,label='VM network '+(index+1);
  if(!network){add(id,label,'attention','An attached network is absent from host inventory.','Refresh the host, then review the VM NIC attachment before starting.');return;}
  const configured=(inventory.sharedNetworks??[]).find(item=>'shared:'+item.id===network.id);
  const mode=configured?.mode??(network.mode==='Shared NAT / DHCP'?'nat':network.mode==='Shared isolated Ethernet - static guest addresses'?'isolated':network.mode==='Bridged LAN - external addressing'?'bridged':network.mode);
  if(network.state==='Ownership unresolved'||network.state==='error'||inventory.direct&&network.state&&!['Running','Ready on demand'].includes(network.state))add(id+'-ownership',label+' ownership','attention','Network ownership, gateway or uplink state needs attention.','Review network recovery and the configured uplink before making changes. Do not delete retained VM data.');
  if(network.active===false)add(id+'-runtime',label+' runtime','unverified','The network is not currently active. This alone does not establish a guest connectivity failure.','Start the intended VM when ready, then refresh and verify its network inside the guest.');
  if(mode==='Per-VM user-mode NAT (not a shared LAN)'){
   add(id+'-mode',label+' addressing','ready','Per-VM NAT is configured; it is not a shared network between VMs.','Check the guest DHCP address, default route and DNS. Use a shared network when VMs must communicate.');
  }else if(mode==='nat'){
   add(id+'-mode',label+' addressing','ready',inventory.direct?'Shared NAT is configured with DHCP, DNS and outbound networking.':'A NAT network is recorded by libvirt.','Check the guest address, default route and DNS. Configuration does not prove Internet access.');
  }else if(['isolated','internal'].includes(mode)){
   add(id+'-mode',label+' addressing','unverified',inventory.direct?'This isolated network needs static guest addresses; it provides no outbound gateway.':'An internal network is configured; guest addressing follows its libvirt configuration.','Give guests compatible addresses and verify same-subnet communication. Do not expect Internet access from isolation.');
  }else if(mode==='bridged'){
   const bridge=inventory.bridgePrerequisites;
   add(id+'-mode',label+' bridge',bridge?.available===false?'attention':'unverified','A bridge attachment is configured; uplink and guest connectivity have not been tested.','Check the prepared host bridge/TAP and its device permissions. Verify addressing and reachability inside the guest.');
  }else add(id+'-mode',label+' mode','unverified','This network mode has no automated connectivity verification.','Review the network configuration and test from the guest.');
 });
 add('reachability','Guest connectivity','unverified','No guest address, DNS resolution, port reachability or Internet connection was probed.','In the guest, inspect its address and routes, resolve the intended hostname, and test only the intended service port.');
 if(inventory.direct)add('routing','Between VM subnets','unverified','Separate VM subnets are not automatically routed. A VNet groups address space.','For cross-subnet access, configure an explicit router and return routes. Review LAN/VPN overlap before changing host networking.');
 return {checks};
}
