import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
const browser=await chromium.launch();
try {
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
 const mutations=[],errors=[];
 // Documentation capture must never mutate the real host or substitute inventory.
 await page.route('**/api/**',route=>{
  if(route.request().method()==='GET')return route.continue();
  mutations.push(route.request().method());return route.abort();
 });
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://127.0.0.1:1442');
 await expect(page).toHaveTitle('VirtuFold · Virtualization Manager');
 await expect(page.locator('.brand strong')).toHaveText('VirtuFold');
 await expect(page.locator('.host-scope small')).toHaveText('QEMU / KVM');
 for(const [label,file]of [['Lab Overview','overview'],['Virtual Machines','vms'],['Virtual Networks','networks'],['Disks','disks'],['Settings','settings']]){
  const inventory=file==='overview'?null:page.waitForResponse(response=>response.url().endsWith('/api/host/inventory'));
  await page.getByRole('navigation').getByRole('button',{name:label,exact:true}).click();
  // The initial overview is already selected and does not trigger another request.
  if(inventory)assert.equal((await inventory).status(),200);
  await expect(page.locator('.brand strong')).toBeVisible();
  if(file==='networks')await page.getByRole('combobox',{name:'Subnet mode',exact:true}).selectOption('nat');
  await page.mouse.move(1420,70);
  await page.screenshot({path:`../../docs/user/images/${file}.png`,fullPage:false});
 }
 assert.deepEqual(mutations,[],'Capture attempted a host mutation');
 assert.deepEqual(errors,[],'Browser errors during capture');
 console.log('Captured five current VirtuFold views using real read-only inventory.');
}finally{await browser.close();}
