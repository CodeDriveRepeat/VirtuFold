// A loopback-only SSH fixture, using ephemeral test keys and the system OpenSSH
// client. It forwards only to the owned test service; no host SSH configuration,
// user account, authorized_keys or firewall rules are changed.
import ssh2 from 'ssh2';
const {Server,utils}=ssh2;
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createServer,connect} from 'node:net';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
export async function viewerTunnel(root,targetPort){
 const directory=path.join(root,'ssh');await mkdir(directory);
 const system=path.join(process.env.SystemRoot,'System32/OpenSSH'),run=promisify(execFile);
 const hostKey=path.join(directory,'host-key'),clientKey=path.join(directory,'client-key');
 for(const file of [hostKey,clientKey])await run(path.join(system,'ssh-keygen.exe'),['-q','-t','ed25519','-N','','-f',file],{windowsHide:true,timeout:15000});
 const allowed=utils.parseKey(await readFile(clientKey+'.pub'));if(allowed instanceof Error)throw allowed;
 const clients=new Set();let forwards=0,authenticated=false;
 const server=new Server({hostKeys:[await readFile(hostKey)]},client=>{
  clients.add(client);client.on('error',()=>{});client.once('close',()=>clients.delete(client));
  client.on('authentication',context=>{
   if(context.username!=='fixture'||context.method!=='publickey'||context.key.algo!==allowed.type||!context.key.data.equals(allowed.getPublicSSH())||(context.signature&&allowed.verify(context.blob,context.signature,context.hashAlgo)!==true))return context.reject();
   context.accept();
  });
  client.on('ready',()=>{
   authenticated=true;client.on('session',(_accept,reject)=>reject());
   client.on('tcpip',(accept,reject,info)=>{
    if(info.destIP!=='127.0.0.1'||info.destPort!==targetPort)return reject();
    const destination=connect({host:'127.0.0.1',port:targetPort});
    destination.on('error',()=>destination.destroy());
    destination.once('connect',()=>{forwards++;const stream=accept();stream.on('error',()=>destination.destroy());destination.on('close',()=>stream.destroy());stream.once('close',()=>destination.destroy());stream.pipe(destination).pipe(stream);});
   });
  });
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');const sshPort=server.address().port;
 const hostPublic=(await readFile(hostKey+'.pub','utf8')).trim().split(/\s+/).slice(0,2).join(' '),known=path.join(directory,'known_hosts');await writeFile(known,`[127.0.0.1]:${sshPort} ${hostPublic}\n`);
 const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const proxyPort=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
 const child=spawn(path.join(system,'ssh.exe'),['-F','NUL','-N','-D','127.0.0.1:'+proxyPort,'-p',String(sshPort),'-i',clientKey,'-o','IdentitiesOnly=yes','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','UserKnownHostsFile='+known,'-o','GlobalKnownHostsFile=NUL','-o','ExitOnForwardFailure=yes','-o','ConnectTimeout=5','fixture@127.0.0.1'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
 const closed=once(child,'close');let stderr='';child.stderr.on('data',data=>stderr=(stderr+data).slice(-2048));
 async function close(){if(child.exitCode===null&&child.signalCode===null)child.kill();await closed;for(const client of clients)client.end();await new Promise(resolve=>server.close(resolve));}
 try{
  const deadline=Date.now()+15000;
  while(Date.now()<deadline){if(child.exitCode!==null)throw Error('Test SSH client failed: '+stderr);if(authenticated){const ready=await new Promise(resolve=>{const socket=connect(proxyPort,'127.0.0.1');socket.once('connect',()=>{socket.destroy();resolve(true);});socket.once('error',()=>resolve(false));});if(ready)return {proxy:'socks5://127.0.0.1:'+proxyPort,get forwards(){return forwards;},close};}await delay(100);}
  throw Error('Test SSH tunnel did not authenticate and start its listener');
 }catch(error){await close();throw error;}
}
