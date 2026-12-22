// Opt-in Windows runtime acceptance: diskless Alpine guests, no user VM data.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
import {monitor} from '../scripts/qmp.mjs';
import {changeNetwork,readVNets,readNetworks,ensureNetwork} from '../scripts/networks.mjs';
import {contact} from '../scripts/session.mjs';
assert.equal(process.platform,'win32');
const runtime=path.resolve(process.argv[2]),binary=path.join(runtime,'qemu-system-x86_64.exe');
const iso=path.resolve('../../.native-build/alpine-virt-3.25.1-x86_64.iso');
assert.equal(createHash('sha256').update(await readFile(iso)).digest('hex'),'898a1dbca84095f8d154feb34c190d2e7d0c158057bf4013b41b666212d57352');
const root=path.resolve('test-evidence','nat-guests-'+randomUUID());await mkdir(root,{recursive:true});
await promisify(execFile)('tar.exe',['-xf',iso,'-C',root,'boot/vmlinuz-virt','boot/initramfs-virt'],{windowsHide:true,timeout:30000});
const guests=[],networks=[];
async function guest(name,network){
 const id=randomUUID(),directory=path.join(root,name);await mkdir(directory);
 const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const accepted=once(server,'connection');
 const child=spawn(binary,['-L',path.join(runtime,'share'),'-machine','q35','-accel','whpx','-cpu','host','-m','256','-smp','1','-uuid',id,'-name','VirtuFold NAT acceptance '+name,'-display','none',
  '-kernel',path.join(root,'boot/vmlinuz-virt'),'-initrd',path.join(root,'boot/initramfs-virt'),'-append','console=ttyS0,115200 modules=loop,squashfs,sd-mod,usb-storage,virtio_pci,virtio_net',
  '-drive',`file=${iso.replaceAll('\\','/').replaceAll(',',',,')},media=cdrom,readonly=on,format=raw`,
  '-netdev',`socket,id=nic,connect=127.0.0.1:${network.dataPort}`,'-device',`virtio-net-pci,netdev=nic,mac=52:54:00:20:00:${String(guests.length+1).padStart(2,'0')}`,
  '-chardev',`socket,id=serial,host=127.0.0.1,port=${server.address().port}`,'-serial','chardev:serial','-qmp','stdio'],{cwd:directory,windowsHide:true});
 const closed=once(child,'close'),qmp=monitor(child,15000),lifetime=setTimeout(()=>child.kill(),5*60*1000);
 const state={child,closed,qmp,lifetime,server,directory,id,serial:'',transcript:'',stderr:'',socket:null};guests.push(state);child.stderr.on('data',b=>state.stderr+=b);
 await qmp.ready(id);let timer;
 try{[state.socket]=await Promise.race([accepted,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Serial connection timed out')),10000);})]);}finally{clearTimeout(timer);}server.close();
 state.socket.setEncoding('utf8');state.socket.on('data',b=>{state.serial+=b;state.transcript+=b;if(b.includes('\x1b[6n'))state.socket.write('\x1b[1;1R');});state.socket.on('error',()=>{});
 async function wait(pattern,timeout=90000){const deadline=Date.now()+timeout;while(Date.now()<deadline){if(pattern.test(state.serial.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'').replaceAll('\r','')))return;if(child.exitCode!==null)throw Error(state.stderr);await delay(100);}throw Error('Guest serial deadline: '+state.serial.slice(-1800));}
 await wait(/login:\s*$/);state.socket.write('root\n');await wait(/:~#\s*$/);
 async function command(text){const marker='VF_NAT_'+randomUUID().replaceAll('-','');state.serial='';state.socket.write(`(${text}) && printf '\\n${marker}\\n'\n`);await wait(new RegExp('\\r?\\n'+marker+'\\r?\\n'),60000);return state.serial;}
 return {state,command};
}
try{
 await changeNetwork(root,'vnet',{name:'Acceptance',cidr:'10.40.0.0/16'},[]);const [vnet]=await readVNets(root);
 await changeNetwork(root,'subnet',{name:'SharedNat',vnetId:vnet.id,cidr:'10.40.1.0/24',mode:'nat'},[]);
 await changeNetwork(root,'network',{name:'Separate',mode:'isolated'},[]);
 const registry=await readNetworks(root);for(const network of registry)networks.push(await ensureNetwork(root,network,binary));
 const nat=networks.find(n=>n.mode==='nat'),isolated=networks.find(n=>n.name==='Separate');
 const a=await guest('guest-a',nat);await a.command('ip link set eth0 up && udhcpc -n -q -i eth0 && ip -4 addr show eth0 && ip route');
 const b=await guest('guest-b',nat);await b.command('ip link set eth0 up && udhcpc -n -q -i eth0 && ip -4 addr show eth0');
 const c=await guest('separate-guest',isolated);await c.command('ip addr add 10.40.1.100/24 dev eth0 && ip link set eth0 up');
 await a.command('ping -c 2 -W 3 10.40.1.5 && nslookup example.com && wget -T 20 -q -O /dev/null http://example.com');
 await a.command('! ping -c 2 -W 2 10.40.1.100');
 const result={root,host:'Windows',accelerator:'whpx',guest:'Alpine 3.25.1',sharedDhcp:true,guestToGuestIp:true,externalDns:true,externalTcpHttp:true,separateSwitchNotReachable:true};
 await writeFile(path.join(root,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{
 for(const state of guests){clearTimeout(state.lifetime);await state.qmp.quit().catch(()=>{});if(state.child.exitCode===null&&state.child.signalCode===null)state.child.kill();await state.closed;state.socket?.destroy();if(state.server.listening)state.server.close();await writeFile(path.join(state.directory,'serial.log'),state.transcript);await writeFile(path.join(state.directory,'stderr.log'),state.stderr);}
 for(const network of networks)await contact(path.join(root,'networks',network.id),network.id,'shutdown').catch(()=>{});
}
