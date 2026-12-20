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
await fs.mkdir('test-evidence',{recursive:true});
try {
 await page.goto('http://127.0.0.1:1442');
 await page.getByRole('button',{name:'Virtual Networks',exact:true}).click();
 for(const [index,mode] of ['internal','nat'].entries()) {
  const name=`veyra-ui-${mode}-${Date.now()}`;
  await page.getByLabel('Network name',{exact:true}).fill(name);
  await page.getByLabel('Subnet (CIDR)',{exact:true}).fill(`10.246.${213+index}.0/24`);
  await page.locator('select[name="mode"]').selectOption(mode);
  await page.getByRole('button',{name:'Create network',exact:true}).click();
  const row=page.getByTestId('managed-network').filter({hasText:name});
  await expect(row).toBeVisible({timeout:15000});created.push(name);
  const xml=await virsh('net-dumpxml',name);
  assert.match(xml,/<dhcp>/);assert.match(xml,/<range /);assert.match(xml,new RegExp(`10\\.246\\.${213+index}\\.1`));
  if(mode==='internal')assert.doesNotMatch(xml,/<forward\b/);else assert.match(xml,/<forward mode=['"]nat['"]/);
  evidence.push({name,mode,xml});await page.screenshot({path:`test-evidence/live-network-${mode}.png`,fullPage:true});
 }
} finally {
 for(const name of created.reverse()) {
  const row=page.getByTestId('managed-network').filter({hasText:name});
  await row.getByRole('button',{name:'Remove network',exact:true}).click();
  await expect(row).toHaveCount(0,{timeout:15000});
  await assert.rejects(virsh('net-info',name));
 }
 await browser.close();
}
assert.equal(await virsh('net-list','--all','--uuid'),before);
await fs.writeFile('test-evidence/live-networks.json',JSON.stringify({passed:true,evidence,cleanup:'Original network UUID inventory restored'},null,2));
console.log('PASS: internal and NAT networks created through UI; subnet/DHCP/mode XML verified; both removed through UI; original network inventory restored.');
