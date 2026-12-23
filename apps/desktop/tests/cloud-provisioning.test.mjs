import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,readFile,rm,writeFile,lstat} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';import ssh2 from 'ssh2';import {cloudConfig,provisionSeed,readinessTarget,waitForGuest} from '../scripts/cloud-provisioning.mjs';import {forwardedSshPort} from '../scripts/qmp.mjs';import {cloudImageSource,cloudImage} from '../scripts/cloud-images.mjs';import {createHash} from 'node:crypto';
const key=ssh2.utils.generateKeyPairSync('ed25519'),network={managed:true,cidr:'10.70.1.0/24',mode:'nat',networkId:'shared:test'},data={name:'web',ipv4Address:'10.70.1.30',cloudInit:{hostname:'web',sshPublicKey:key.public}},url='https://cloud-images.ubuntu.com/minimal/releases/noble/release-20261211/ubuntu-24.04-minimal-cloudimg-amd64.img';
test('cloud input requires owned subnet, safe static IP and public key; guest commands stay data',()=>{
 const value=cloudConfig(data,network);assert.equal(value.address,data.ipv4Address);assert.equal(value.username,'labuser');
 for(const ip of ['10.70.1.0','10.70.1.1','10.70.1.2','10.70.1.4','10.70.1.19','10.70.1.255','10.71.1.30'])assert.throws(()=>cloudConfig({...data,ipv4Address:ip},network));
 assert.throws(()=>cloudConfig(data,{...network,managed:false}));assert.throws(()=>cloudConfig({...data,ipv4Address:'10.0.2.30'},{...network,cidr:'10.0.0.0/16'}),/overlap/);assert.throws(()=>cloudConfig({...data,cloudInit:{...data.cloudInit,sshPublicKey:key.private}},network));
 assert.throws(()=>cloudConfig({...data,cloudInit:{...data.cloudInit,files:{'/etc/../bad':'x'}}},network));
 assert.equal(readinessTarget('http://10.70.1.31:8080',value),'http://10.70.1.31:8080/');
 for(const target of ['http://169.254.169.254','http://example.com','https://127.0.0.1','http://user:password@127.0.0.1'])assert.throws(()=>readinessTarget(target,value));
});
test('QEMU assigns one owned loopback SSH endpoint',()=>{
 const line=' TCP[HOST_FORWARD] 16 127.0.0.1 40293 10.0.2.15 22 0 0';assert.equal(forwardedSshPort(line),40293);
 for(const value of ['',line+'\n'+line,line.replace('127.0.0.1','0.0.0.0'),line.replace('40293','0')])assert.throws(()=>forwardedSshPort(value));
});
test('cloud image cache verifies bytes, does not publish failures or accept modified images',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-images-'));try{
 const bytes=Buffer.from('test qcow2 boundary'),sha=createHash('sha256').update(bytes).digest('hex'),config={imageUrl:url,imageSha256:sha,size:8},run=async()=>({stdout:JSON.stringify({format:'qcow2','virtual-size':1024})});let requests=0;const response=async()=>{requests++;return new Response(bytes)};
 const image=await cloudImage(root,config,'fixture',response,run);assert.equal((await readFile(image.file)).toString(),bytes.toString());await cloudImage(root,config,'fixture',response,run);assert.equal(requests,1);
 await writeFile(image.file,'changed');await assert.rejects(cloudImage(root,config,'fixture',response,run),/changed/);
 await assert.rejects(cloudImage(root,{...config,imageSha256:'0'.repeat(64)},'fixture',response,run),/SHA-256/);
 for(const value of [url.replace('https:','http:'),url.replace('cloud-images.ubuntu.com','localhost'),url.replace('release-20261211','current'),url+'?token=bad'])assert.throws(()=>cloudImageSource(value,sha));
 }finally{await rm(root,{recursive:true,force:true})}
});
test('NoCloud seed creates pinned private identities and never regenerates them',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-seed-test-'));try{
 const config=cloudConfig(data,network),id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';const provision=await provisionSeed(root,id,config,{labMac:'52:54:00:00:00:01',managementMac:'52:54:00:00:00:02'});
 const keyfile=path.join(root,'provisioning-key.json'),secrets=JSON.parse(await readFile(keyfile,'utf8'));assert.equal(secrets.id,id);assert.equal(secrets.hostHash.length,64);assert(!JSON.stringify(provision).includes('PRIVATE'));assert((await lstat(path.join(root,'cloud-init.iso'))).size>0);
 if(process.platform!=='win32')assert.equal((await lstat(keyfile)).mode&0o777,0o600);
 await assert.rejects(provisionSeed(root,id,config,{labMac:'52:54:00:00:00:01'}),/EEXIST/);
 await assert.rejects(waitForGuest({directory:root,id,provisioning:provision,timeout:10,check:async()=>({state:'shut off'})}),/stopped/);
 }finally{await rm(root,{recursive:true,force:true})}
});
