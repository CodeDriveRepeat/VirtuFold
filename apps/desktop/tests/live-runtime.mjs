// Opt-in real-host acceptance: no intercepted requests or mocked host commands.
import assert from 'node:assert/strict';
import {chromium,expect} from '@playwright/test';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';

const exec=promisify(execFile),base='http://127.0.0.1:1441';
const vir=async(...args)=>(await exec('/usr/bin/virsh',['-c','qemu:///system',...args],{timeout:30000})).stdout.trim();
const ids=async(kind)=>(await vir(kind==='vm'?'list':'net-list','--all','--uuid')).split('\n').filter(Boolean).sort();
const before={vms:await ids('vm'),networks:await ids('network')};
const state=await fs.mkdtemp('/tmp/virtufold-live-audit-');
const name='virtufold-live-'+Date.now(),subnetName=name+'-subnet';
const evidence={name,state,checks:{},cleanup:{},api:[]};
let service,browser,page,parent,subnet,vm,disk,connection,log='',serverLog='';
await fs.mkdir('test-evidence',{recursive:true});
const collector=createServer(socket=>{connection=socket;socket.on('data',data=>{log+=data.toString()})});
await new Promise(resolve=>collector.listen(0,'127.0.0.1',resolve));
async function start(){
 service=spawn(process.execPath,['scripts/serve.mjs','--no-open'],{env:{...process.env,VIRTUFOLD_PORT:'1441',XDG_STATE_HOME:state},stdio:['ignore','pipe','pipe']});
 service.stderr.on('data',data=>serverLog+=data);
 await Promise.race([once(service.stdout,'data'),once(service,'exit').then(()=>{throw Error('Dedicated service did not start: '+serverLog)})]);
}
async function stop(){if(service&&service.exitCode===null&&service.signalCode===null){service.kill();await once(service,'exit')}}
async function api(url,method='GET',data){
 const session=await fetch(base+'/api/session').then(r=>r.json());
 const response=await fetch(base+url,{method,headers:{Origin:base,'X-VirtuFold-Token':session.token,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
 const result=await response.json();if(!response.ok)throw Error(JSON.stringify(result));return result;
}
async function wait(text,from=0,timeout=180000){
 const until=Date.now()+timeout;
 while(!log.slice(from).includes(text)){
  if(Date.now()>until)throw Error('Guest did not report '+text+': '+log.slice(-2000));
  await new Promise(resolve=>setTimeout(resolve,500));
 }
}
async function command(text,marker){const offset=log.length;connection.write(text+'\n');await wait('\r\n'+marker,offset);return log.slice(offset)}
const phase=text=>console.log('LIVE:',text);
let failure;
try{
 const original=await fs.readFile('/tmp/virtufold-iso-fixture/alpine.iso');
 evidence.isoSourceHash=createHash('sha256').update(original).digest('hex');
 assert.equal(evidence.isoSourceHash,'5e0879304cfbc433bcafd007f5ef88f6c717020bf739a7636b5d5598fd1b4671');
 evidence.serialIsoHash=createHash('sha256').update(await fs.readFile('/tmp/virtufold-iso-fixture/serial.iso')).digest('hex');
 await start();
 const inventory=await api('/api/host/inventory');assert.equal(inventory.capabilities.backend,'libvirt');
 assert.deepEqual(inventory.machines.map(row=>row.id).sort(),before.vms);
 evidence.checks.realInventory=true;
 browser=await chromium.launch();page=await browser.newPage();page.on('dialog',dialog=>dialog.accept());
 page.on('response',response=>{if(response.url().startsWith(base+'/api/'))evidence.api.push({path:new URL(response.url()).pathname,status:response.status(),method:response.request().method()})});
 await page.goto(base);await page.getByRole('button',{name:'Virtual Networks',exact:true}).click();
 await page.getByLabel('VNet name',{exact:true}).fill(name);await page.getByLabel('VNet address space (CIDR)',{exact:true}).fill('10.246.215.0/24');await page.getByRole('button',{name:'Create VNet',exact:true}).click();
 await expect(page.getByTestId('vnet').filter({hasText:name})).toBeVisible();parent=(await api('/api/host/inventory')).vnets.find(row=>row.name===name);
 await page.getByLabel('Parent VNet',{exact:true}).selectOption(parent.id);await page.getByLabel('Subnet name',{exact:true}).fill(subnetName);await page.getByLabel('Subnet (CIDR)',{exact:true}).fill('10.246.215.0/24');await page.getByLabel('Subnet mode',{exact:true}).selectOption('nat');await page.getByRole('button',{name:'Create subnet',exact:true}).click();
 await expect(page.getByTestId('subnet').filter({hasText:subnetName})).toBeVisible();subnet=(await api('/api/host/inventory')).subnets.find(row=>row.name===subnetName);
 evidence.subnet=subnet;evidence.vnet=parent;
 assert.match(await vir('net-dumpxml',subnet.networkId),/<forward mode=['"]nat['"]/);evidence.checks.realSubnet=true;
 phase('Created VNet and real NAT/DHCP subnet through the UI');
 await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();
 await page.getByLabel('VM name',{exact:true}).fill(name);await page.getByLabel('Installer ISO',{exact:true}).fill('/tmp/virtufold-iso-fixture/serial.iso');await page.getByLabel('Virtual CPUs',{exact:true}).fill('1');await page.getByLabel('Memory (MiB)',{exact:true}).fill('1024');await page.getByLabel('System disk (GiB)',{exact:true}).fill('2');await page.getByLabel('Serial port (optional)',{exact:true}).fill(String(collector.address().port));await page.locator('.persistent select[name=network]').selectOption(subnet.networkId);await page.getByRole('button',{name:'Create persistent VM',exact:true}).click();
 let row=page.getByTestId('persistent-vm').filter({hasText:name});await expect(row).toBeVisible({timeout:60000});vm=(await api('/api/persistent-vms')).find(row=>row.name===name);
 assert.equal(await vir('domname',vm.id),name);assert.match(await vir('domblklist',vm.id,'--inactive'),new RegExp(vm.disk.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));evidence.vm=vm;
 await page.getByRole('button',{name:'Disks',exact:true}).click();const previous=(await api('/api/host/inventory')).volumes.map(v=>v.name);
 await page.getByLabel('Capacity (GiB)',{exact:true}).fill('1');await page.getByRole('button',{name:'Create data disk',exact:true}).click();
 await expect.poll(async()=>((await api('/api/host/inventory')).volumes.filter(v=>v.managed&&!previous.includes(v.name)).length)).toBe(1);
 disk=(await api('/api/host/inventory')).volumes.find(v=>v.managed&&!previous.includes(v.name));
 evidence.disk=disk;
 const diskRow=page.getByTestId('managed-disk').filter({hasText:disk.name});await diskRow.locator('select[name=id]').selectOption(vm.id);await diskRow.getByRole('button',{name:'Attach disk',exact:true}).click();await expect(diskRow.getByRole('button',{name:'Detach disk',exact:true})).toBeVisible();
 assert.ok((await vir('domblklist',vm.id,'--inactive')).includes(disk.file));
 await assert.rejects(api('/api/host/remove-disk','POST',{name:disk.name}),/Disk in use/);evidence.checks.realDataDiskAndRefusal=true;
 await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();row=page.getByTestId('persistent-vm').filter({hasText:name});await row.getByRole('button',{name:'Start VM',exact:true}).click();
 await wait('login:');connection.write('root\n');await wait('localhost:~#');phase('Real KVM guest booted the verified ISO');
 const install="printf 'auto lo\\niface lo inet loopback\\nauto eth0\\niface eth0 inet dhcp\\n' > /etc/network/interfaces; ifup eth0; setup-hostname virtufold-live; setup-apkrepos -1; rc-update add networking boot; apk add acpid && rc-update add acpid default; export KERNELOPTS='console=ttyS0,115200'; export ERASE_DISKS=/dev/vda; yes y | setup-disk -m sys /dev/vda";
 await command(install,'Installation is complete.');evidence.checks.installed=true;phase('Linux installed onto the actual QCOW2 system disk');
 connection.write('poweroff\n');await expect.poll(async()=>{await page.getByRole('button',{name:'Refresh VMs',exact:true}).click();return row.innerText()},{timeout:60000}).toContain('shut off');
 await row.getByRole('button',{name:'Eject ISO',exact:true}).click();await expect(row).toContainText('ISO ejected');
 let offset=log.length;await row.getByRole('button',{name:'Start VM',exact:true}).click();await wait('login:',offset);connection.write('root\n');await wait('virtufold-live:~#',offset);evidence.checks.bootFromDisk=true;
 await command("echo virtufold-live-marker > /root/virtufold-marker; echo virtufold-data-marker | dd of=/dev/vdb bs=512 conv=sync,fsync; sync; dd if=/dev/vdb bs=512 count=1 2>/dev/null | grep -q virtufold-data-marker && echo VIRTUFOLD_DATA_PASS",'VIRTUFOLD_DATA_PASS');evidence.checks.guestDiskIO=true;
 const bootBefore=(await command("echo BOOT_ID=$(cat /proc/sys/kernel/random/boot_id)",'BOOT_ID=')).match(/\r\nBOOT_ID=([a-f0-9-]+)/)[1];
 await stop();assert.equal(await vir('domstate',vm.id),'running');await start();await page.reload();await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();row=page.getByTestId('persistent-vm').filter({hasText:name});await expect(row).toContainText('running');
 const bootAfter=(await command("echo BOOT_ID=$(cat /proc/sys/kernel/random/boot_id)",'BOOT_ID=')).match(/\r\nBOOT_ID=([a-f0-9-]+)/)[1];assert.equal(bootAfter,bootBefore);evidence.checks.managerRestartPreservedGuest=true;phase('Manager restarted; guest boot identity and data remained live');
 offset=log.length;await row.getByRole('button',{name:'Reboot VM',exact:true}).click();await wait('Linux version',offset);await wait('login:',offset);connection.write('root\n');await wait('virtufold-live:~#',offset);
 await command("test \"$(cat /root/virtufold-marker)\" = virtufold-live-marker && echo VIRTUFOLD_PERSIST_PASS; ping -c 2 10.246.215.1 >/dev/null && echo VIRTUFOLD_NETWORK_PASS",'VIRTUFOLD_NETWORK_PASS');assert.ok(log.slice(offset).includes('\r\nVIRTUFOLD_PERSIST_PASS'));evidence.checks.rebootAndPersistence=true;evidence.checks.guestNetwork=true;
 await command("wget -qO /tmp/alpine-public https://dl-cdn.alpinelinux.org/alpine/v3.23/releases/x86_64/latest-releases.yaml && grep -q alpine /tmp/alpine-public && echo VIRTUFOLD_INTERNET_PASS",'VIRTUFOLD_INTERNET_PASS');evidence.checks.guestInternet=true;
 await row.screenshot({path:'test-evidence/real-vm-card.png'});
 await row.getByRole('button',{name:'Shut down',exact:true}).click();await expect.poll(async()=>{await page.getByRole('button',{name:'Refresh VMs',exact:true}).click();return row.innerText()},{timeout:60000}).toContain('shut off');assert.equal(await vir('domstate',vm.id),'shut off');evidence.checks.gracefulShutdown=true;phase('UI reboot, persisted writes, real networking and graceful shutdown passed');
}catch(error){failure=error;console.error(error)}finally{
 const errors=[];
 async function cleanup(operation){try{await operation()}catch(error){errors.push(error.message)}}
 if(service?.exitCode!==null||service?.signalCode!==null)await cleanup(start);
 await cleanup(async()=>{
  const owned=(await api('/api/persistent-vms')).find(row=>row.name===name||row.id===vm?.id);
  if(!owned)return;vm=owned;
  assert.equal(await vir('domname',vm.id),name,'Only the test-owned VM may be stopped');
  if(await vir('domstate',vm.id)!=='shut off')await vir('destroy',vm.id);
  await api('/api/persistent-vms/'+vm.id+'/remove','POST',{});
 });
 if(disk)await cleanup(async()=>{await api('/api/host/remove-disk','POST',{name:disk.name});await assert.rejects(fs.access(disk.file),{code:'ENOENT'})});
 if(subnet)await cleanup(()=>api('/api/host/remove-subnet','POST',{id:subnet.id}));
 if(parent)await cleanup(()=>api('/api/host/remove-vnet','POST',{id:parent.id}));
 await cleanup(async()=>{assert.deepEqual(await ids('vm'),before.vms);assert.deepEqual(await ids('network'),before.networks);evidence.cleanup.originalResourceInventoryRestored=true});
 if(vm?.disk)await cleanup(async()=>{await assert.rejects(fs.access(vm.disk),{code:'ENOENT'});await assert.rejects(fs.access(vm.iso),{code:'ENOENT'});evidence.cleanup.systemDiskAndInstallerRemoved=true});
 connection?.destroy();collector.close();if(browser)await browser.close();await stop();
 evidence.cleanup.errors=errors;evidence.passed=!failure&&!errors.length;evidence.error=failure?.message;
 await fs.writeFile('test-evidence/live-runtime.log',log);await fs.writeFile('test-evidence/live-runtime-server.log',serverLog);await fs.writeFile('test-evidence/live-runtime-result.json',JSON.stringify(evidence,null,2));
 if(!errors.length)await fs.rm(state,{recursive:true,force:true});
 if(errors.length)console.error('Cleanup needs review:',errors,'state:',state);
 if(failure||errors.length)process.exitCode=1;else phase('PASS: owned resources removed; original domain/network inventory restored');
}
