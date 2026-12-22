import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {monitor} from './qmp.mjs';
import {natSettings} from './networks.mjs';

export function gatewayArgs(network,port,id){
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid shared switch port');
 let uplink;
 if(network.mode==='bridged'){
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(network.bridgeAdapterId??'')||typeof network.bridgeAdapterName!=='string'||!/^[\x20-\x7e]{1,128}$/.test(network.bridgeAdapterName))throw Error('A verified TAP adapter identity and supported name are required');
  uplink='tap,id=router,ifname='+network.bridgeAdapterName.replaceAll(',',',,');
 }else{
  const settings=natSettings(network.cidr);uplink=`user,id=router,net=${network.cidr},host=${settings.gateway},dns=${settings.dns},dhcpstart=${settings.dhcp}`;
 }
 return ['-machine','none','-accel','tcg','-m','16','-nodefaults','-display','none','-uuid',id,
  '-netdev',uplink,
  '-netdev','hubport,id=upstream,hubid=0,netdev=router',
  '-netdev',`socket,id=lan,connect=127.0.0.1:${port}`,
  '-netdev','hubport,id=downstream,hubid=0,netdev=lan','-qmp','stdio'];
}
export async function startGateway(binary,network,port,id){
 if(!binary)throw Error('A QEMU runtime with the selected uplink, hubport and socket backends is required');
 // This is a libslirp network helper with no guest CPU or disk, not a VM whose
 // selected accelerator is being changed. It never runs a guest OS.
 const child=spawn(binary,gatewayArgs(network,port,id),{windowsHide:true});
 let diagnostics='',pending='';const append=value=>{diagnostics=(diagnostics+value).slice(-2048);};
 child.stderr.on('data',bytes=>append(bytes.toString()));
 child.stdout.on('data',bytes=>{pending=(pending+bytes.toString()).slice(-8192);let end;while((end=pending.indexOf('\n'))>=0){const line=pending.slice(0,end).trim();pending=pending.slice(end+1);if(line&&!line.startsWith('{'))append(line+'\n');}});
 const closed=once(child,'close'),qmp=monitor(child,10000);
 try{await qmp.ready(id);}catch(error){child.kill();await closed.catch(()=>{});throw Error((network.mode==='bridged'?'Prepared TAP bridge':'Shared NAT')+' gateway could not start: '+error.message+(diagnostics.trim()?' '+diagnostics.trim():'')+(network.mode==='bridged'?' Check the dedicated TAP driver, device permissions and whether another application is using that adapter.':''));}
 let stopping=false;
 return {
  error:()=>!stopping&&(child.exitCode!==null||child.signalCode!==null||qmp.error)?qmp.error||'Shared NAT gateway exited':null,
  async stop(){stopping=true;try{await qmp.quit();}catch(error){if(child.exitCode===null&&child.signalCode===null)throw error;}await closed;},
  async abort(){stopping=true;child.kill();await closed.catch(()=>{});},
 };
}
