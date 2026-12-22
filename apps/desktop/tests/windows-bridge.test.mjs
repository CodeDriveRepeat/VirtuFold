import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {bridgeCandidates,windowsBridgeStatus} from '../scripts/windows-bridge.mjs';
import {changeNetwork,readNetworks} from '../scripts/networks.mjs';
import {gatewayArgs} from '../scripts/network-gateway.mjs';
const id=index=>`${String(index).padStart(8,'0')}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;
const snapshot=()=>({adapters:[
 {id:id(1),index:1,name:'Dedicated TAP',hardware:false,type:53,medium:0,status:'Disconnected',service:'tap0901',version:'9.27.0.0',bridgeBinding:false},
 {id:id(2),index:2,name:'Ethernet',hardware:true,type:6,medium:14,status:'Up',service:'ethernet',version:'1.0',bridgeBinding:false},
 {id:id(3),index:3,name:'Network Bridge',hardware:false,type:6,medium:0,status:'Up',service:'bridge',version:'10.0',bridgeBinding:true}],stack:[{higher:3,lower:1},{higher:3,lower:2}]});
test('prepared bridges require an actual stack path, bridge binding, supported TAP and active Ethernet',()=>{
 assert.equal(bridgeCandidates(snapshot())[0].available,true);
 for(const change of [data=>data.stack.pop(),data=>data.stack.shift(),data=>data.adapters[2].bridgeBinding=false,data=>data.adapters[1].status='Disconnected',data=>{data.adapters[1].type=71;data.adapters[1].medium=9;},data=>data.adapters[0].status='Disabled',data=>data.adapters[0].name='TÄP']){
  const data=snapshot();change(data);assert.equal(bridgeCandidates(data)[0].available,false);
 }
 const old=snapshot();old.adapters[0].version='8.0';assert.deepEqual(bridgeCandidates(old),[]);
 const cyclic=snapshot();cyclic.stack.push({higher:1,lower:3});assert.throws(()=>bridgeCandidates(cyclic),/Cyclic/);
});
test('bridge detection queries the selected runtime and preserves actionable unsupported-host errors',async()=>{
 let calls=0;
 const run=async(file,args)=>{calls++;return {stdout:args[0]==='-netdev'?'user tap socket hubport':JSON.stringify(snapshot())};};
 assert.equal((await windowsBridgeStatus('qemu',{platform:'win32',run})).available,true);assert.equal(calls,2);
 assert.equal((await windowsBridgeStatus('qemu',{platform:'darwin',run})).available,false);assert.equal(calls,2);
 const missing=await windowsBridgeStatus('qemu',{platform:'win32',run:async()=>({stdout:'user socket'})});assert.equal(missing.available,false);assert.match(missing.reason,/does not include.*TAP/);
});
test('bridged resources reserve one TAP, use external addressing and never substitute user-mode NAT',async t=>{
 const home=await mkdtemp(path.join(tmpdir(),'virtufold-bridge-'));t.after(()=>rm(home,{recursive:true,force:true}));
 const request={name:'External',mode:'bridged',bridgeAdapterId:id(1)},options={bridgeAdapters:bridgeCandidates(snapshot())};
 await assert.rejects(changeNetwork(home,'network',request,[]),/verified prepared TAP/);
 await changeNetwork(home,'network',request,[],options);const [network]=await readNetworks(home);
 assert.equal(network.bridgeAdapterId,id(1));assert.equal(network.mode,'bridged');assert.equal(network.cidr,undefined);
 await assert.rejects(changeNetwork(home,'network',{...request,name:'Duplicate'},[],options),/already belongs/);
 await assert.rejects(changeNetwork(home,'subnet',{...request,name:'WrongSubnet'},[],options),/external addressing/);
 const args=gatewayArgs({...network,bridgeAdapterName:'Dedicated,TAP'},23456,network.id);
 assert.ok(args.includes('tap,id=router,ifname=Dedicated,,TAP'));assert.ok(!args.some(arg=>arg.startsWith('user,')));assert.ok(!args.includes('-drive'));
 assert.throws(()=>gatewayArgs({...network,bridgeAdapterName:'bad\nname'},23456,network.id),/verified TAP/);
 await changeNetwork(home,'remove-network',{id:network.id},[]);assert.deepEqual(await readNetworks(home),[]);
});
