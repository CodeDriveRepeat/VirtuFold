// Disposable loopback Ethernet delivery test; no external guest traffic.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {connect} from 'node:net';
import {changeNetwork,readNetworks,ensureNetwork} from '../scripts/networks.mjs';
import {contact} from '../scripts/session.mjs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {hardwareArgs} from '../scripts/hardware.mjs';
const runtime=path.resolve(process.argv[2]||'C:/Program Files/qemu');
const root=path.resolve('test-evidence','network-'+randomUUID());await mkdir(root,{recursive:true});
await changeNetwork(root,'network',{name:'Shared',mode:'isolated'},[]);
await changeNetwork(root,'network',{name:'Separate',mode:'isolated'},[]);
const networks=await readNetworks(root),switches=[];
const id='shared:'+networks[0].id;
const sessions=[];let sender;
const marker=Buffer.from('VirtuFold loopback smoke '+randomUUID());
const packet=Buffer.concat([Buffer.from('ffffffffffff52540012345688b5','hex'),marker]);
try{
 for(let i=0;i<3;i++){
  const network=await ensureNetwork(root,networks[i===2?1:0]);
  switches.push(network);
  const hardware={version:1,controller:'virtio',display:'VGA',bootOrder:'c',nics:[{model:'e1000e',network:id}]};
  const args=hardwareArgs(hardware,false,null,{[id]:network},'smoke-'+i);
  // Storage is irrelevant to this paused NIC/backend check.
  const drive=args.indexOf('-drive');args.splice(drive,2);
  const file=path.join(root,'guest-'+i+'.pcap');
  const child=spawn(path.join(runtime,'qemu-system-x86_64'+(process.platform==='win32'?'.exe':'')),['-L',path.join(runtime,'share'),'-accel','tcg','-m','64','-S','-display','none',...args,'-object','filter-dump,id=capture,netdev=net0,file='+file.replaceAll('\\','/'),'-qmp','stdio'],{windowsHide:true});
  let stderr='';child.stderr.on('data',d=>stderr+=d);child.stdin.on('error',()=>{});
  const closed=once(child,'close'),timer=setTimeout(()=>child.kill(),15000);
  const iterator=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  const reply=async()=>{for(;;){const {value,done}=await iterator.next();if(done)throw Error(stderr);const msg=JSON.parse(value);if(!msg.event)return msg;}};
  const execute=async command=>{child.stdin.write(JSON.stringify({execute:command})+'\n');const msg=await reply();assert.ok('return' in msg,JSON.stringify(msg));return msg.return;};
  sessions.push({child,closed,timer,execute,file,stderr});
  assert.ok((await reply()).QMP);await execute('qmp_capabilities');
  // Network delivery is paused with the guest; start it after negotiation.
  await execute('cont');
 }
 sender=connect(switches[0].dataPort,'127.0.0.1');await once(sender,'connect');
 const prefix=Buffer.alloc(4);prefix.writeUInt32BE(packet.length);sender.write(Buffer.concat([prefix,packet]));
 await new Promise(r=>setTimeout(r,500));
 for(const session of sessions){await session.execute('quit');await session.closed;clearTimeout(session.timer);}
 const captures=await Promise.all(sessions.map(s=>readFile(s.file)));
 assert.ok(captures[0].includes(marker),'first shared VM must receive the frame');
 assert.ok(captures[1].includes(marker),'second shared VM must receive the same frame');
 assert.ok(!captures[2].includes(marker),'another isolated network must not receive the frame');
 const result={root,sharedDelivery:true,separateNetworkIsolation:true};await writeFile(path.join(root,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{
 sender?.destroy();
 for(const s of sessions){clearTimeout(s.timer);if(s.child.exitCode===null)s.child.kill();await s.closed;}
 for(const n of networks)await contact(path.join(root,'networks',n.id),n.id,'shutdown').catch(()=>{});
}
