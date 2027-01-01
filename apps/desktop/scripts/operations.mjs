// Reserve every conflict key before running; disjoint operations never wait on one another.
export function operationQueue(){
 const pending=new Map();
 return (operation,...keys)=>{
  keys=[...new Set(keys.filter(Boolean))];
  if(!keys.length)keys=['resources'];
  const result=Promise.all(keys.map(key=>pending.get(key))).then(operation);
  const settled=result.catch(()=>{});
  for(const key of keys)pending.set(key,settled);
  settled.then(()=>{
   for(const key of keys)if(pending.get(key)===settled)pending.delete(key);
  });
  return result;
 };
}
export function vmKeys(action,id){
 return [id && 'vm:'+id,...(['clone','resize','export-disk','start','create-cloud','import','snapshot-create','snapshot-restore','snapshot-delete','backup-create','backup-restore','create','eject','remove','configure','mount','network','remove-network','update-vlan','vnet','remove-vnet','subnet','remove-subnet','disk','attach','detach','remove-disk','nic','update-nic','remove-nic','attach-nic','detach-nic'].includes(action)?['resources']:[])];
}
