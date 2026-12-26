import {test,expect} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};

test('OVF definition import reviews source settings and sends a stopped source without invented CPU values',async({page})=>{
 let submitted:any;
 await page.route('**/api/**',route=>{
  const request=route.request();
  if(request.url().endsWith('/session'))return route.fulfill({json:{token:'fixture'}});
  if(request.url().endsWith('/inventory'))return route.fulfill({json:{capabilities:contracts.direct,direct:true,machines:[],networks:[],disks:[],volumes:[],nics:[],accelerators:[{id:'tcg',available:true}],networkModes:['Offline']}});
  if(request.method()==='POST'){submitted=request.postDataJSON();return route.fulfill({status:400,json:{error:'Fixture stops before disk conversion'}});}
  return route.fulfill({json:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Import a VM',exact:true}).click();
 await page.getByLabel('Source file on host',{exact:true}).fill('/reviewed/guest.ovf');await page.getByLabel('Imported VM name',{exact:true}).fill('PortableGuest');
 await page.getByRole('button',{name:'Next',exact:true}).click();
 await expect(page.locator('.destination-settings')).toBeHidden();
 await page.getByLabel('Import accelerator',{exact:true}).selectOption('tcg');await page.getByRole('button',{name:'Next',exact:true}).click();
 await expect(page.getByText('From source definition',{exact:true})).toBeVisible();
 await page.getByLabel('I have fully shut down').check();await page.getByRole('button',{name:'Import a copy',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Fixture stops before disk conversion');
 expect(submitted.file).toBe('/reviewed/guest.ovf');expect(submitted.sourceStopped).toBe(true);expect(submitted.cpu).toBeNull();expect(submitted.ram).toBeNull();
});
