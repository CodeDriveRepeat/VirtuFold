import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {connect} from 'node:net';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {changeNetwork,readNetworks,ensureNetwork} from '../scripts/networks.mjs';
import {contact} from '../scripts/session.mjs';

test('host-local VLAN access ports separate traffic and reject tagged ingress',async t=>{
 const home=await mkdtemp(path.join(tmpdir(),'vlan-access-'));
 t.after(()=>rm(home,{recursive:true,force:true}));
 for(const vlan of [42,43])await changeNetwork(home,'network',{name:'test'+vlan,mode:'vlan',vlan},[]);
 await assert.rejects(changeNetwork(home,'network',{name:'dup',mode:'vlan',vlan:42},[]));
 const [a,b]=await readNetworks(home);
 const update={id:a.id,previousVlan:42,vlan:44};
 await assert.rejects(changeNetwork(home,'update-vlan',update,[{hardware:{nics:[{network:'shared:'+a.id}]}}]));
 await changeNetwork(home,'update-vlan',update,[]);
 const switches=[],clients=[];
 try{
  for(const n of await readNetworks(home))switches.push(await ensureNetwork(home,n,process.execPath));
  const seen=[[],[],[]];
  for(const [i,n] of [switches[0],switches[0],switches[1]].entries()){
   const socket=connect(n.dataPort,'127.0.0.1');clients.push(socket);await once(socket,'connect');socket.on('data',bytes=>seen[i].push(bytes));
  }
  const frame=Buffer.alloc(64);frame.writeUInt32BE(60);frame.writeUInt16BE(0x0800,16);const tagged=Buffer.from(frame);tagged.writeUInt16BE(0x8100,16);
  // A following untagged frame proves that the switch processed the preceding tagged frame.
  await sleep(100);clients[0].write(Buffer.concat([tagged,frame]));
  for(let n=0;n<100&&!seen[1].length;n++)await sleep(20);
  assert.deepEqual(Buffer.concat(seen[1]),frame);assert.equal(seen[2].length,0);
  assert.equal((await contact(path.join(home,'networks',a.id),a.id)).vlan,44);
 }finally{
  clients.forEach(s=>s.destroy());
  for(const n of [a,b])await changeNetwork(home,'remove-network',{id:n.id},[]);
 }
 assert.deepEqual(await readNetworks(home),[]);
});
