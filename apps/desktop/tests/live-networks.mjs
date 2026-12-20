await fs.mkdir('test-evidence',{recursive:true});
import { chromium, expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const exec=promisify(execFile);
const virsh=async(...args)=>(await exec('/usr/bin/virsh',['-c','qemu:///system',...args])).stdout;
const before=await virsh('net-list','--all','--uuid');
const browser=await chromium.launch({headless:true});
const page=await browser.newPage();
page.on('dialog',d=>d.accept());
const created=[],evidence=[];
const parentName='virtufold-ui-'+Date.now();let parentCreated=false;
await fs.mkdir('test-evidence',{recursive:true});
try {
 await page.goto('http://127.0.0.1:1442');
 await page.getByRole('button',{name:'Virtual Networks',exact:true}).click();
 await page.getByLabel('VNet name',{exact:true}).fill(parentName);await page.getByLabel('VNet address space (CIDR)',{exact:true}).fill('10.246.212.0/22');await page.getByRole('button',{name:'Create VNet',exact:true}).click();await expect(page.getByTestId('vnet').filter({hasText:parentName})).toBeVisible();parentCreated=true;
 const parent=(await page.request.get(new URL('/api/host/inventory',page.url()).href).then(r=>r.json())).vnets.find(v=>v.name===parentName);
 for(const [index,mode] of ['internal','nat'].entries()) {
  const name=`virtufold-ui-${mode}-${Date.now()}`;
  await page.getByLabel('Parent VNet',{exact:true}).selectOption(parent.id);
  await page.getByLabel('Subnet name',{exact:true}).fill(name);
  await page.getByLabel('Subnet (CIDR)',{exact:true}).fill(`10.246.${213+index}.0/24`);
  await page.locator('select[name="mode"]').selectOption(mode);
  await page.getByRole('button',{name:'Create subnet',exact:true}).click();
  const row=page.getByTestId('subnet').filter({hasText:name});
  await expect(row).toBeVisible({timeout:15000});
  const subnet=(await page.request.get(new URL('/api/host/inventory',page.url()).href).then(r=>r.json())).subnets.find(s=>s.vnetId===parent.id&&s.name===name);created.push(subnet);
  const xml=await virsh('net-dumpxml',subnet.networkId);
  assert.match(xml,/<dhcp>/);assert.match(xml,/<range /);assert.match(xml,new RegExp(`10\\.246\\.${213+index}\\.1`));
  if(mode==='internal')assert.doesNotMatch(xml,/<forward\b/);else assert.match(xml,/<forward mode=['"]nat['"]/);
  evidence.push({name,mode,xml});await page.screenshot({path:`test-evidence/live-network-${mode}.png`,fullPage:true});
 }
} finally {
 for(const subnet of created.reverse()) {
  const name=subnet.name;
  const row=page.getByTestId('subnet').filter({hasText:name});
  await row.getByRole('button',{name:'Remove subnet',exact:true}).click();
  await expect(row).toHaveCount(0,{timeout:15000});
  await assert.rejects(virsh('net-info',subnet.networkId));
 }
 if(parentCreated){const row=page.getByTestId('vnet').filter({hasText:parentName});await row.getByRole('button',{name:'Remove VNet',exact:true}).click();await expect(row).toHaveCount(0);}
 await browser.close();
}
assert.equal(await virsh('net-list','--all','--uuid'),before);
await fs.writeFile('test-evidence/live-networks.json',JSON.stringify({passed:true,evidence,cleanup:'Original network UUID inventory restored'},null,2));
console.log('PASS: internal and NAT subnets created under one VNet through UI; subnet/DHCP/mode XML verified; both removed through UI; original network inventory restored.');
