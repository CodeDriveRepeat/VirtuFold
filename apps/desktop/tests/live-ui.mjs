import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
const config=JSON.parse(await fs.readFile(process.argv[2],'utf8'));
const browser=await chromium.launch({headless:true});const page=await browser.newPage();page.on('dialog',d=>d.accept());
await page.goto('http://127.0.0.1:1440');
const nav=async name=>page.getByRole('button',{name,exact:true}).click();
const result={vms:[],network:'',disks:[]};
try {
 await nav('Virtual Networks');await page.getByRole('button',{name:'Create temporary network',exact:true}).click();await page.getByRole('button',{name:'Remove temporary network',exact:true}).waitFor();
 result.network=await page.locator('.host-resources tbody tr td').first().textContent();
 await nav('Disks');
 for(let i=0;i<2;i++){await page.getByRole('button',{name:'Create temporary disk',exact:true}).click();await page.getByRole('button',{name:'Remove temporary disk',exact:true}).nth(i).waitFor();}
 result.disks=await page.locator('.host-resources tbody tr td:first-child').allTextContents();
 await nav('Virtual Machines');
 for(let i=0;i<2;i++){
 await page.getByLabel('kernel',{exact:true}).fill(config.kernel);await page.getByLabel('initrd',{exact:true}).fill(config.initrds[i]);await page.getByLabel('serialPort',{exact:true}).fill(String(config.ports[i]));
 await page.getByLabel('Attach disk',{exact:true}).selectOption({label:result.disks[i]});
 await page.getByRole('button',{name:'Create temporary VM',exact:true}).click();await page.getByTestId('temporary-vm').nth(i).waitFor();
 result.vms.push(await page.getByTestId('temporary-vm').nth(i).locator('b').textContent());
 await page.getByTestId('temporary-vm').nth(i).getByRole('button',{name:'Start temporary VM',exact:true}).click();
 }
 result.resources = {vms:await page.request.get('http://127.0.0.1:1440/api/temporary-vms').then(r=>r.json()),disks:await page.request.get('http://127.0.0.1:1440/api/resources/disk').then(r=>r.json()),networks:await page.request.get('http://127.0.0.1:1440/api/resources/network').then(r=>r.json())};
 await page.screenshot({path:'test-evidence/live-ui-vms.png',fullPage:true});await fs.writeFile(config.result,JSON.stringify(result));
 // Python collector marks successful real guest serial checks before cleanup.
 for(let i=0;i<90;i++){try{await fs.access(config.done);break;}catch{}await new Promise(r=>setTimeout(r,1000));}
} finally {
 async function removeOwned(navName, names, buttonName) {
  await nav(navName);
  for(const name of names) {
   const row=page.locator(buttonName==='Remove temporary VM'?'[data-testid="temporary-vm"]':'.host-resources tbody tr').filter({hasText:name});
   await row.waitFor({state:'visible',timeout:15000}); {await row.getByRole('button',{name:buttonName,exact:true}).click();await row.waitFor({state:'detached',timeout:15000});}
  }
 }
 await removeOwned('Virtual Machines',result.vms,'Remove temporary VM');
 await removeOwned('Disks',result.disks,'Remove temporary disk');
 await removeOwned('Virtual Networks',[result.network].filter(Boolean),'Remove temporary network');
 await browser.close();
}
