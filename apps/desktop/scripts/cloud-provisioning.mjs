import {mkdir,writeFile,readFile,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ssh2 from 'ssh2';
const {Client,utils}=ssh2;
import {cidrRange,natSettings} from './networks.mjs';
const seedTool=fileURLToPath(new URL('../tools/virtufold-seed'+(process.platform==='win32'?'.exe':''),import.meta.url));
const ipv4=value=>{if(typeof value!=='string'||!/^\d{1,3}(\.\d{1,3}){3}$/.test(value))throw Error('Use an IPv4 address within the selected subnet.');const parts=value.split('.').map(Number);if(parts.some(p=>p>255))throw Error('Invalid IPv4 address');return parts.reduce((a,b)=>a*256+b,0);};
export function cloudConfig(data,network,{direct=true}={}){
 const init=data.cloudInit;
 if(!init||typeof init!=='object'||!network?.cidr||network.managed===false)throw Error('Choose an owned subnet and a cloud-init configuration.');
 const range=cidrRange(network.cidr),address=ipv4(data.ipv4Address);
 const management=cidrRange('10.0.2.0/24');if(direct&&range.start<=management.end&&management.start<=range.end)throw Error('Choose a lab subnet that does not overlap the per-VM management network 10.0.2.0/24.');
 if(address<=range.start+1||address>=range.end)throw Error('The guest address must be inside its subnet and must not use the network, gateway or broadcast address.');
 if(direct&&network.mode==='nat'){const settings=natSettings(network.cidr);if(address===ipv4(settings.dns)||(address>=ipv4(settings.dhcp)&&address<=ipv4(settings.dhcpEnd)))throw Error('Choose a static guest address outside the subnet DHCP and DNS ranges.');}
 const hostname=init.hostname??String(data.name).toLowerCase().replaceAll('_','-'),username=init.username??'labuser';
 if(typeof hostname!=='string'||!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(hostname)||typeof username!=='string'||username==='root'||!/^[a-z_][a-z0-9_-]{0,30}$/.test(username))throw Error('Use a valid Linux hostname and a non-root username.');
 const publicKey=typeof init.sshPublicKey==='string'?init.sshPublicKey.trim():'';
 if(!publicKey||publicKey.length>16384||/[\r\n]/.test(publicKey))throw Error('Provide one SSH public key, not a private key.');
 const parsed=utils.parseKey(publicKey);if(parsed instanceof Error||parsed.isPrivateKey())throw Error('Provide a valid SSH public key.');
 const packages=init.packages??[],commands=init.commands??[],files=init.files??{};
 if(!Array.isArray(packages)||packages.length>50||packages.some(p=>typeof p!=='string'||!/^[a-z0-9][a-z0-9+.:_-]{0,100}$/.test(p))||!Array.isArray(commands)||commands.length>50||commands.some(p=>typeof p!=='string'||p.length>4096)||typeof files!=='object'||Array.isArray(files)||files===null||Object.entries(files).some(([file,text])=>!/^\/[A-Za-z0-9_./-]+$/.test(file)||file.split('/').includes('..')||typeof text!=='string'||text.length>16384)||Buffer.byteLength(JSON.stringify(init))>32768)throw Error('Cloud-init configuration exceeds its supported limits.');
 return {hostname,username,publicKey,packages,commands,files,address:data.ipv4Address,cidr:network.cidr,primaryNetwork:network.networkId,gateway:network.ranges?.[0]?.gateway,direct};
}
function keyPair(){const pair=utils.generateKeyPairSync('ed25519');if(pair instanceof Error)throw pair;return pair;}
export async function provisionSeed(directory,id,config,{labMac,managementMac},tool=seedTool){
 await mkdir(directory,{recursive:true,mode:0o700});
 const client=keyPair(),host=keyPair(),hostHash=createHash('sha256').update(utils.parseKey(host.public).getPublicSSH()).digest('hex');
 const secrets={version:1,id,username:config.username,clientKey:client.private,hostHash};
 await writeFile(path.join(directory,'provisioning-key.json'),JSON.stringify(secrets),{flag:'wx',mode:0o600});
 const userdata={hostname:config.hostname,preserve_hostname:false,manage_etc_hosts:true,disable_root:true,ssh_pwauth:false,ssh_deletekeys:true,ssh_genkeytypes:['ed25519'],ssh_keys:{ed25519_private:host.private,ed25519_public:host.public},users:[{name:config.username,groups:['sudo'],sudo:['ALL=(ALL) NOPASSWD:ALL'],shell:'/bin/bash',lock_passwd:true,ssh_authorized_keys:[config.publicKey,client.public]}],...(config.packages.length?{package_update:true,packages:config.packages}:{}),...(config.commands.length?{runcmd:config.commands}:{}),write_files:Object.entries(config.files).map(([file,content])=>({path:file,content,owner:'root:root',permissions:'0644'})),resize_rootfs:true};
 const lab={match:{macaddress:labMac},'set-name':'lab0',dhcp4:false,addresses:[config.address+'/'+config.cidr.split('/')[1]]};
 if(!config.direct&&config.gateway&&config.gateway!=='None (isolated)'){lab.routes=[{to:'default',via:config.gateway}];lab.nameservers={addresses:[config.gateway]};}
 const ethernets={lab};if(managementMac)ethernets.management={match:{macaddress:managementMac},'set-name':'mgmt0',dhcp4:true};
 if(!userdata.write_files.length)delete userdata.write_files;
 const files={'meta-data':JSON.stringify({'instance-id':id,'local-hostname':config.hostname})+'\n','user-data':'#cloud-config\n'+JSON.stringify(userdata)+'\n','network-config':JSON.stringify({version:2,ethernets})+'\n'};
 const output=path.join(directory,'cloud-init.iso');
 await new Promise((resolve,reject)=>{const child=spawn(tool,[output],{windowsHide:true,stdio:['pipe','ignore','pipe']});let reason='';child.stderr.on('data',b=>{reason=(reason+b).slice(-2048);});child.once('error',reject);child.stdin.on('error',reject);child.once('close',code=>code===0?resolve():reject(Error('NoCloud media creation failed: '+reason)));child.stdin.end(JSON.stringify(files));});
 return {version:1,hostname:config.hostname,username:config.username,address:config.address,cidr:config.cidr,primaryNetwork:config.primaryNetwork,labMac,...(managementMac?{managementMac}:{})};
}
export function readinessTarget(value,provisioning){
 if(!value)return null;const url=new URL(value);
 if(url.protocol!=='http:'||url.username||url.password||url.hash||value.length>1024)throw Error('Readiness HTTP checks require a plain HTTP URL without credentials.');
 const number=ipv4(url.hostname),range=cidrRange(provisioning.cidr);
 if(url.hostname!=='127.0.0.1'&&(number<=range.start||number>=range.end))throw Error('HTTP readiness targets must be guest loopback or inside the lab subnet.');return url.href;
}
function sshExec(endpoint,secrets,command,timeout=10000){
 return new Promise((resolve,reject)=>{
  const connection=new Client();let output='',settled=false,hostMismatch=false;
  const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);connection.end();error?reject(error):resolve(value);};
  const timer=setTimeout(()=>{connection.destroy();finish(Error('Guest SSH check timed out'));},timeout);
  connection.on('error',()=>finish(Error(hostMismatch?'Guest SSH host key did not match; readiness was refused.':'Guest SSH is not ready.')));
  connection.on('ready',()=>connection.exec(command,(error,stream)=>{if(error)return finish(Error('Guest check could not start'));stream.on('data',data=>{output+=data.toString();if(output.length>65536){stream.close();finish(Error('Guest check output exceeded its limit'));}});stream.stderr.on('data',()=>{});stream.on('close',code=>finish(null,{code,output}));}));
  connection.connect({host:endpoint.host,port:endpoint.port,username:secrets.username,privateKey:secrets.clientKey,hostHash:'sha256',hostVerifier:hash=>{hostMismatch=hash!==secrets.hostHash;return !hostMismatch;},readyTimeout:timeout,tryKeyboard:false});
 });
}
const quote=value=>"'"+value.replaceAll("'","'\"'\"'")+"'";
export async function waitForGuest({directory,id,provisioning,endpoint,check,timeout=900,httpUrl='',httpContains='',signal}){
 if(!Number.isInteger(timeout)||timeout<10||timeout>1800||typeof httpContains!=='string'||httpContains.length>256)throw Error('Use a readiness timeout of 10–1800 seconds and a short HTTP expectation.');
 const url=readinessTarget(httpUrl,provisioning),file=path.join(directory,'provisioning-key.json');if(!(await lstat(file)).isFile())throw Error('Provisioning key must be an owned regular file');const secrets=JSON.parse(await readFile(file,'utf8'));
 if(secrets.id!==id||secrets.version!==1||secrets.username!==provisioning.username||!/^[a-f0-9]{64}$/.test(secrets.hostHash))throw Error('Provisioning identity mismatch');
 const deadline=Date.now()+timeout*1000;let last='Waiting for guest SSH and cloud-init';
 while(Date.now()<deadline){
  signal?.throwIfAborted();const current=await check();if(current.state!=='running')throw Error('The VM stopped while waiting for readiness.');
  try{
   const target=await endpoint(current);if(target.host!=='127.0.0.1'||!Number.isInteger(target.port)||target.port<1024||target.port>65535)throw Object.assign(Error('Owned SSH forwarding endpoint unavailable'),{fatal:true});const status=await sshExec(target,secrets,'sudo -n cloud-init status --format json');let init;try{init=JSON.parse(status.output);}catch{last='Waiting for cloud-init status';}
   if(init?.status==='error'||status.code===2)throw Object.assign(Error('cloud-init reported errors. Inspect the guest logs; VM and state were retained.'),{fatal:true});
   if(init?.status==='done'&&status.code===0){
    const identity=await sshExec(target,secrets,'hostname');if(identity.code!==0||identity.output.trim()!==provisioning.hostname)throw Error('Waiting for the configured guest hostname');
    let command='hostname';
    if(url){const python="import sys,urllib.request; no_redirect=type('NoRedirect',(urllib.request.HTTPRedirectHandler,),{'redirect_request':lambda *args:None}); r=urllib.request.build_opener(urllib.request.ProxyHandler({}),no_redirect()).open(sys.argv[1],timeout=5); b=r.read(65537).decode(); assert r.status==200 and len(b)<=65536 and sys.argv[2] in b; print('ready')";command='python3 -c '+quote(python)+' '+quote(url)+' '+quote(httpContains);}
    const result=await sshExec(target,secrets,command);if(result.code===0){const after=await check();if(after.state!=='running'||after.generation!==current.generation)throw Object.assign(Error('VM launch changed during readiness checks'),{fatal:true});return {ready:true,address:provisioning.address,hostname:provisioning.hostname,sshHost:target.host,sshPort:target.port,checkedAt:new Date().toISOString()};}
    last='Waiting for the guest HTTP readiness check';
   }else last='Waiting for cloud-init to finish';
  }catch(error){if(error.fatal||error.message.includes('host key did not match'))throw error;last=error.message;}
  await new Promise(resolve=>setTimeout(resolve,2000));
 }
 throw Error('Readiness timed out: '+last+'. The VM and configuration were retained.');
}
