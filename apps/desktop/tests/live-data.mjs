await fs.mkdir('test-evidence',{recursive:true});
import {chromium,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
const exec=promisify(execFile),virsh=async(...args)=>(await exec('/usr/bin/virsh',['-c','qemu:///system',...args])).stdout;
const dir=await fs.mkdtemp(tmpdir()+'/virtufold-data-qa-'),name='virtufold-data-qa-'+Date.now(),iso=dir+'/fixture.iso';
await fs.mkdir(dir+'/content');await fs.writeFile(dir+'/content/README','Nonbootable VirtuFold test media');
await exec('xorriso',['-as','mkisofs','-o',iso,dir+'/content']);
const browser=await chromium.launch(),page=await browser.newPage();page.on('dialog',d=>d.accept());
let disk='',diskPath='',vmCreated=false;const evidence={name};
const nav=async name=>page.getByRole('button',{name,exact:true}).click();
try {
 await page.goto('http://127.0.0.1:1442');await nav('Virtual Machines');
 await page.getByLabel('VM name',{exact:true}).fill(name);await page.getByLabel('Installer ISO',{exact:true}).fill(iso);await page.getByLabel('System disk (GiB)',{exact:true}).fill('1');
 const selectedNetwork=(await page.request.get(new URL('/api/host/inventory',page.url()).href).then(r=>r.json())).networks.find(n=>n.name==='default'&&n.active);
 assert.ok(selectedNetwork,'This host-specific test requires an active default network');
 await page.locator('.persistent select[name=network]').selectOption(selectedNetwork.id);
 await page.getByRole('button',{name:'Create persistent VM',exact:true}).click();
 const vm=page.getByTestId('persistent-vm').filter({hasText:name});await expect(vm).toBeVisible({timeout:20000});vmCreated=true;
 evidence.vmDisks=await virsh('domblklist',name,'--inactive');
 await nav('Disks');const before=await page.getByTestId('managed-disk').locator('b').allTextContents();
 await page.getByLabel('Capacity (GiB)',{exact:true}).fill('1');await page.getByRole('button',{name:'Create data disk',exact:true}).click();
 await expect.poll(async()=>(await page.getByTestId('managed-disk').locator('b').allTextContents()).length).toBe(before.length+1);
 disk=(await page.getByTestId('managed-disk').locator('b').allTextContents()).find(x=>!before.includes(x));
 const row=page.getByTestId('managed-disk').filter({hasText:disk});await row.locator('select[name="id"]').selectOption({label:name});await row.getByRole('button',{name:'Attach disk',exact:true}).click();await expect(row.getByRole('button',{name:'Detach disk',exact:true})).toBeVisible();
 diskPath=(await virsh('vol-path',disk,'--pool','default')).trim();const attached=await virsh('domblklist',name,'--inactive');assert.ok(attached.includes(diskPath));evidence.attached=attached;
 await assert.rejects(exec('/usr/bin/python3',['scripts/host.py','remove-disk',JSON.stringify({name:disk})]),e=>{assert.match(e.stderr,/Disk in use/);evidence.deletionRefusal=e.stderr;return true;});
 await fs.mkdir('test-evidence',{recursive:true});await page.screenshot({path:'test-evidence/live-data-attached.png',fullPage:true});
 await row.getByRole('button',{name:'Detach disk',exact:true}).click();await expect(row.getByRole('button',{name:'Attach disk',exact:true})).toBeVisible();assert.ok(!(await virsh('domblklist',name,'--inactive')).includes(diskPath));
 await row.getByRole('button',{name:'Delete disk',exact:true}).click();await expect(row).toHaveCount(0);await assert.rejects(virsh('vol-info',disk,'--pool','default'));disk='';
} finally {
 if(disk) {await nav('Disks');const row=page.getByTestId('managed-disk').filter({hasText:disk});if(await row.getByRole('button',{name:'Detach disk',exact:true}).count()){await row.getByRole('button',{name:'Detach disk',exact:true}).click();await expect(row.getByRole('button',{name:'Delete disk',exact:true})).toBeVisible();}await row.getByRole('button',{name:'Delete disk',exact:true}).click();await expect(row).toHaveCount(0);}
 if(vmCreated){await nav('Virtual Machines');const row=page.getByTestId('persistent-vm').filter({hasText:name});await row.getByRole('button',{name:'Remove VM',exact:true}).click();await expect(row).toHaveCount(0);await assert.rejects(virsh('dominfo',name));}
 await browser.close();await fs.rm(dir,{recursive:true,force:true});
}
for(const line of evidence.vmDisks.split('\n')){const file=line.trim().split(/\s+/)[1];if(file?.startsWith('/'))await assert.rejects(fs.access(file));}
await assert.rejects(fs.access(iso));if(diskPath)await assert.rejects(fs.access(diskPath));
evidence.cleanup='VM, system disk, copied ISO, data disk and source fixture removed';await fs.writeFile('test-evidence/live-data.json',JSON.stringify(evidence,null,2));console.log('PASS persistent data disk create, attach, deletion refusal, detach, delete; VM and fixtures cleaned');
