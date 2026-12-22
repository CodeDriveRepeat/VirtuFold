import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {readNetworks,readVNets,changeNetwork,resolveNetworks,cidrRange,natSettings} from '../scripts/networks.mjs';
import {gatewayArgs} from '../scripts/network-gateway.mjs';
import {hardwareArgs,validateHardware} from '../scripts/hardware.mjs';
test('shared isolated networks survive reload, block attached removal, and build loopback-only QEMU backends',async t=>{
 const home=await mkdtemp(path.join(tmpdir(),'virtufold-networks-'));t.after(()=>rm(home,{recursive:true,force:true}));
 const created=await changeNetwork(home,'network',{name:'Lab',mode:'isolated'},[]);
 const [network]=await readNetworks(home),id='shared:'+network.id;assert.equal(created.id,network.id);
 const hardware={version:1,controller:'virtio',display:'VGA',bootOrder:'c',nics:[{model:'e1000e',network:id}]};
 const options=resolveNetworks(hardware,await readNetworks(home));options[id].dataPort=23456;
 const first=hardwareArgs(hardware,false,null,options,'vm-a'),second=hardwareArgs(hardware,false,null,options,'vm-b');
 assert.ok(first.includes('socket,id=net0,connect=127.0.0.1:23456'));
 assert.notEqual(first.find(a=>a.includes('mac=')),second.find(a=>a.includes('mac=')));
 assert.equal(first.find(a=>a.includes('connect=')),second.find(a=>a.includes('connect=')));
 await assert.rejects(changeNetwork(home,'remove-network',{id:network.id},[{state:'shut off',hardware}]),/Detach/);
 await assert.rejects(changeNetwork(home,'network',{name:'Lab',mode:'isolated'},[]),/unique/);
 await assert.rejects(changeNetwork(home,'network',{name:'Bridge',mode:'bridge'},[]),/isolated/);
 await changeNetwork(home,'remove-network',{id:network.id},[]);assert.deepEqual(await readNetworks(home),[]);
 assert.throws(()=>resolveNetworks(hardware,[]),/no longer exists/);
 await writeFile(path.join(home,'networks.json'),'{');await assert.rejects(readNetworks(home),/Cannot read/);
});
test('disk attachment IDs cannot escape owned storage and cannot be duplicated',()=>{
 const base={version:1,controller:'sata',display:'VGA',bootOrder:'dc',nics:[]};
 const id='12345678-1234-4321-8765-123456789abc';
 const valid={...base,disks:[{id,size:8}]};
 assert.ok(hardwareArgs(valid,false).includes('file=data-'+id+'.qcow2,format=qcow2,if=none,id=data0'));
 assert.throws(()=>validateHardware({...base,disks:[{id:'../disk',size:8}]}));
 assert.throws(()=>validateHardware({...base,disks:[{id,size:8},{id,size:8}]}));
});
test('VNet/subnet address spaces are persistent, bounded, nonoverlapping resources',async t=>{
 const home=await mkdtemp(path.join(tmpdir(),'virtufold-vnets-'));t.after(()=>rm(home,{recursive:true,force:true}));
 await changeNetwork(home,'vnet',{name:'Lab',cidr:'10.40.0.0/16'},[]);
 const [vnet]=await readVNets(home);
 await changeNetwork(home,'subnet',{name:'Guests',vnetId:vnet.id,cidr:'10.40.1.0/24',mode:'internal'},[]);
 const [subnet]=await readNetworks(home);assert.equal(subnet.vnetId,vnet.id);
 await assert.rejects(changeNetwork(home,'subnet',{name:'Overlap',vnetId:vnet.id,cidr:'10.40.1.0/25',mode:'internal'},[]),/overlap/);
 await assert.rejects(changeNetwork(home,'subnet',{name:'Outside',vnetId:vnet.id,cidr:'10.41.0.0/24',mode:'internal'},[]),/fit/);
 await assert.rejects(changeNetwork(home,'remove-vnet',{id:vnet.id},[]),/child subnets/);
 await changeNetwork(home,'remove-subnet',{id:subnet.id},[]);await changeNetwork(home,'remove-vnet',{id:vnet.id},[]);
 assert.deepEqual(await readVNets(home),[]);
 for(const value of ['10.40.1.1/24','256.0.0.0/24','10.0.0.0/33','not-cidr'])assert.throws(()=>cidrRange(value));
});

test('shared NAT persists within a VNet and constructs a diskless DHCP gateway on its own switch',async t=>{
 const home=await mkdtemp(path.join(tmpdir(),'virtufold-nat-'));t.after(()=>rm(home,{recursive:true,force:true}));
 await changeNetwork(home,'vnet',{name:'Lab',cidr:'10.40.0.0/16'},[]);const [parent]=await readVNets(home);
 await changeNetwork(home,'subnet',{name:'Guests',vnetId:parent.id,cidr:'10.40.1.0/24',mode:'nat'},[]);
 const [network]=await readNetworks(home);assert.equal(network.mode,'nat');
 assert.deepEqual(natSettings(network.cidr),{gateway:'10.40.1.1',dns:'10.40.1.2',dhcp:'10.40.1.4',dhcpEnd:'10.40.1.19'});
 const args=gatewayArgs(network,23456,network.id);
 assert.ok(args.includes('none'));assert.ok(!args.includes('-drive'));assert.ok(args.includes('socket,id=lan,connect=127.0.0.1:23456'));
 assert.ok(args.includes('user,id=router,net=10.40.1.0/24,host=10.40.1.1,dns=10.40.1.2,dhcpstart=10.40.1.4'));
 assert.throws(()=>natSettings('10.40.2.0/28'),/DHCP pool/);
 await assert.rejects(changeNetwork(home,'subnet',{name:'TooSmall',vnetId:parent.id,cidr:'10.40.2.0/28',mode:'nat'},[]),/DHCP pool/);
});
