// Read-only activation checks. Never boot a user's guest to test an update.
export async function assertManagerReadiness({origin,token,native,request=fetch,timeoutMs=60000}){
 const options=()=>({headers:{'X-VirtuFold-Key':token},signal:AbortSignal.timeout(timeoutMs)});
 const response=await request(origin+'/',options());if(!response.ok)throw Error('The candidate cannot serve its frontend.');
 const html=await response.text(),assets=[...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(match=>match[1]);
 if(!html.includes('<html')||!assets.length||assets.length>128||!/<script\b[^>]*\bsrc=["']\/assets\/[^"']+\.m?js(?:\?[^"']*)?["']/.test(html))throw Error('The candidate frontend is incomplete.');
 for(const asset of [...new Set(assets)]){
  const url=new URL(asset,origin);if(url.origin!==origin||!url.pathname.startsWith('/assets/'))throw Error('Invalid candidate frontend asset.');
  const loaded=await request(url.href,options());if(!loaded.ok)throw Error('The candidate frontend asset is missing: '+url.pathname);await loaded.arrayBuffer();
 }
 const inventoryResponse=await request(origin+'/api/host/inventory',options()),inventory=await inventoryResponse.json();
 if(!inventoryResponse.ok||inventory.capabilities?.schemaVersion!==1||!Array.isArray(inventory.machines))throw Error('The candidate cannot read host inventory.');
 if(native&&!inventory.accelerators?.some(item=>item.available))throw Error('The candidate QEMU runtime has no usable accelerator.');
 for(const vm of inventory.machines){
  if(vm.managed===false)continue;
  if(vm.error)throw Error('Existing VM ownership/configuration is unresolved: '+vm.id);
  if(vm.state!=='shut off')throw Error('Existing managed guests must remain stopped during update validation.');
  if(native&&!inventory.accelerators.some(item=>item.id===(vm.accelerator||'tcg')&&item.available))throw Error('The candidate cannot provide the saved accelerator for '+vm.name);
  if(native&&vm.hardware?.tpm==='tpm-crb'&&!inventory.nativeTpm?.available)throw Error('The candidate cannot provide the saved TPM backend for '+vm.name);
  if(native&&vm.guestProfile==='windows11'&&(!inventory.guestRequirements?.windows11?.available||vm.firmwareConfig?.codeSha256!==inventory.guestRequirements.windows11.firmwareCodeSha256))throw Error('The candidate runtime is not qualified for the existing Windows 11 firmware state.');
 }
 return {ready:true};
}

export function watchHealthParent(stop,parent=process){
 if(!parent.connected)throw Error('The updater disconnected before health validation.');
 const disconnected=()=>{void stop();};parent.once('disconnect',disconnected);
 return ()=>parent.off('disconnect',disconnected);
}
