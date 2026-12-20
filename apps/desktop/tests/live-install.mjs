await fs.mkdir('test-evidence',{recursive:true});
import {chromium,expect} from '@playwright/test';
import net from 'node:net';import fs from 'node:fs/promises';import {execFileSync} from 'node:child_process';
const name=`virtufold-qa-install-${Date.now()}`; const netName=name+'-net';const evidence={name,checks:{},cleanup:{}};let log='',connection;
const listener=net.createServer(socket=>{connection=socket;socket.on('data',b=>{log+=b.toString();void fs.writeFile('test-evidence/live-install-progress.log',log);});});await new Promise(r=>listener.listen(0,'127.0.0.1',r));
const wait=async(text,from=0,timeout=180000)=>{const start=Date.now();while(!log.slice(from).includes(text)){if(Date.now()-start>timeout)throw Error(`Guest timed out waiting for ${text}: ${log.slice(-1500)}`);await new Promise(r=>setTimeout(r,500));}};
async function command(cmd,marker){const offset=log.length;connection.write(cmd+'\n');await wait('\r\n'+marker,offset);}
const browser=await chromium.launch();const page=await browser.newPage();page.on('dialog',d=>d.accept());let row;
try{
 await page.goto('http://127.0.0.1:1441');await page.getByRole('button',{name:'Virtual Networks',exact:true}).click();
 await page.getByLabel('VNet name',{exact:true}).fill(name);await page.getByLabel('VNet address space (CIDR)',{exact:true}).fill('10.246.215.0/24');await page.getByRole('button',{name:'Create VNet',exact:true}).click();await expect(page.getByTestId('vnet').filter({hasText:name})).toBeVisible();
 const parent=(await page.request.get(new URL('/api/host/inventory',page.url()).href).then(r=>r.json())).vnets.find(v=>v.name===name);
 await page.getByLabel('Parent VNet',{exact:true}).selectOption(parent.id);await page.getByLabel('Subnet name',{exact:true}).fill(netName);await page.getByLabel('Subnet (CIDR)',{exact:true}).fill('10.246.215.0/24');await page.locator('select[name=mode]').selectOption('nat');await page.locator('select[name=nic]').selectOption('wlo1');await page.getByRole('button',{name:'Create subnet',exact:true}).click();await expect(page.getByTestId('subnet').filter({hasText:netName})).toBeVisible();
 const subnet=(await page.request.get(new URL('/api/host/inventory',page.url()).href).then(r=>r.json())).subnets.find(s=>s.vnetId===parent.id&&s.name===netName);evidence.network=subnet.networkName;
 await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();
 await page.locator('.persistent select[name=network]').selectOption(subnet.networkId);await page.getByLabel('VM name',{exact:true}).fill(name);await page.getByLabel('Installer ISO',{exact:true}).fill('/tmp/virtufold-iso-fixture/serial.iso');await page.getByLabel('Serial port (optional)',{exact:true}).fill(String(listener.address().port));await page.getByRole('button',{name:'Create persistent VM',exact:true}).click();
 row=page.getByTestId('persistent-vm').filter({hasText:name});await row.waitFor({timeout:60000});
 evidence.resource=(await page.request.get('http://127.0.0.1:1441/api/persistent-vms').then(r=>r.json())).find(r=>r.name===name);
 await row.getByRole('button',{name:'Start VM',exact:true}).click();await wait('login:');connection.write('root\n');await wait('localhost:~#');
 const install=`printf 'auto lo\\niface lo inet loopback\\nauto eth0\\niface eth0 inet dhcp\\n' > /etc/network/interfaces; ifup eth0; setup-hostname virtufold-test; setup-apkrepos -1; rc-update add networking boot; apk add acpid; rc-update add acpid default; export KERNELOPTS='console=ttyS0,115200'; export ERASE_DISKS=/dev/vda; yes y | setup-disk -m sys /dev/vda; echo VIRTUFOLD_INSTALL_DONE`;
 await command(install,'Installation is complete.');evidence.checks.installed=true;
 connection.write('poweroff\n');await expect.poll(async()=>{await page.getByRole('button',{name:'Refresh VMs',exact:true}).click();return row.innerText();},{timeout:60000}).toContain('shut off');
 await row.getByRole('button',{name:'Eject ISO',exact:true}).click();await expect(row).toContainText('ISO ejected');
 let offset=log.length;await row.getByRole('button',{name:'Start VM',exact:true}).click();await wait('login:',offset);connection.write('root\n');await wait('virtufold-test:~#',offset);
 await command("echo virtufold-persistent-marker > /root/virtufold-marker; sync; ip route; ping -c 3 10.246.215.1; echo VIRTUFOLD_FIRST_CHECK",'VIRTUFOLD_FIRST_CHECK\r\n');evidence.checks.diskBoot=true;
 offset=log.length;await row.getByRole('button',{name:'Reboot VM',exact:true}).click();await wait('Linux version',offset);offset=log.length;await wait('login:',offset);connection.write('root\n');await wait('virtufold-test:~#',offset);
 await command("test \"$(cat /root/virtufold-marker)\" = virtufold-persistent-marker && echo VIRTUFOLD_PERSIST_PASS; ping -c 3 10.246.215.1 && echo VIRTUFOLD_NETWORK_PASS",'VIRTUFOLD_NETWORK_PASS\r\n');evidence.checks.persistence=log.slice(offset).includes('VIRTUFOLD_PERSIST_PASS\r\n');evidence.checks.network=true;
 await command("wget -qO /tmp/alpine-public https://dl-cdn.alpinelinux.org/alpine/v3.23/releases/x86_64/latest-releases.yaml && grep -q alpine /tmp/alpine-public && echo VIRTUFOLD_INTERNET_PASS",'VIRTUFOLD_INTERNET_PASS\r\n');evidence.checks.internet=true;
 await page.screenshot({path:'test-evidence/live-install.png',fullPage:true});
 await row.getByRole('button',{name:'Shut down',exact:true}).click();await expect.poll(async()=>{await page.getByRole('button',{name:'Refresh VMs',exact:true}).click();return row.innerText();},{timeout:60000}).toContain('shut off');
 await row.getByRole('button',{name:'Remove VM',exact:true}).click();await row.waitFor({state:'detached',timeout:30000});evidence.cleanup.uiRemoved=true;
 await page.getByRole('button',{name:'Subnets',exact:true}).click();const netRow=page.getByTestId('subnet').filter({hasText:netName});await netRow.waitFor();await netRow.getByRole('button',{name:'Remove subnet',exact:true}).click();await netRow.waitFor({state:'detached'});evidence.cleanup.networkAbsent=!execFileSync('virsh',['-c','qemu:///system','net-list','--all','--name'],{encoding:'utf8'}).split('\n').includes(subnet.networkName);
 await page.getByRole('button',{name:'Virtual Networks',exact:true}).click();const vnetRow=page.getByTestId('vnet').filter({hasText:name});await vnetRow.getByRole('button',{name:'Remove VNet',exact:true}).click();await expect(vnetRow).toHaveCount(0);evidence.cleanup.vnetAbsent=true;
 evidence.cleanup.domainAbsent=!execFileSync('virsh',['-c','qemu:///system','list','--all','--name'],{encoding:'utf8'}).split('\n').includes(name);
 const volumes=execFileSync('virsh',['-c','qemu:///system','vol-list','default'],{encoding:'utf8'}).split('\n');for(const key of ['disk','iso']) evidence.cleanup[key+'Absent']=!volumes.some(line=>line.trim().split(/\s+/)[0]===evidence.resource[key].split('/').pop());
 if(!Object.values(evidence.cleanup).every(Boolean))throw Error('Cleanup incomplete');
}finally{
 await fs.writeFile('test-evidence/live-install.log',log);await fs.writeFile('test-evidence/live-install-result.json',JSON.stringify(evidence,null,2));connection?.destroy();listener.close();await browser.close();
}
