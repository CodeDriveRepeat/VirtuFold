import {test,expect} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};

test('quitting the manager requires confirmation and leaves an explicit reopen instruction',async({page})=>{
 let quits=0;
 await page.route('**/api/**',route=>{
  const request=route.request(),url=new URL(request.url()).pathname;
  if(url==='/api/session')return route.fulfill({json:{token:'owner-fixture'}});
  if(url==='/api/application/quit'){
   expect(request.method()).toBe('POST');expect(request.headers()['x-virtufold-token']).toBe('owner-fixture');quits++;
   return route.fulfill({json:{accepted:true}});
  }
  return route.fulfill({json:{capabilities:contracts.direct,machines:[],networks:[],disks:[],volumes:[],nics:[]}});
 });
 await page.goto('/');await page.getByRole('navigation').getByRole('button',{name:'Settings',exact:true}).click();
 page.once('dialog',dialog=>dialog.dismiss());
 await page.getByRole('button',{name:'Quit VirtuFold manager',exact:true}).click();expect(quits).toBe(0);
 page.once('dialog',dialog=>{expect(dialog.message()).toContain('Running VMs will keep running');return dialog.accept();});
 await page.getByRole('button',{name:'Quit VirtuFold manager',exact:true}).click();
 await expect(page.getByRole('heading',{name:'VirtuFold manager stopped',exact:true})).toBeVisible();
 await expect(page.getByRole('status')).toContainText('Running VMs continue');expect(quits).toBe(1);
});

test('failed manager quit keeps settings available and explains the error',async({page})=>{
 await page.route('**/api/**',route=>{
  const url=new URL(route.request().url()).pathname;
  if(url==='/api/session')return route.fulfill({json:{token:'owner-fixture'}});
  if(url==='/api/application/quit')return route.fulfill({status:409,json:{error:'Manager is busy. Wait and retry.'}});
  return route.fulfill({json:{capabilities:contracts.direct,machines:[],networks:[],disks:[],volumes:[],nics:[]}});
 });
 await page.goto('/');await page.getByRole('navigation').getByRole('button',{name:'Settings',exact:true}).click();
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Quit VirtuFold manager',exact:true}).click();
 await expect(page.getByRole('alert').filter({hasText:'Manager is busy.'})).toHaveText('Manager is busy. Wait and retry.');
 await expect(page.getByRole('button',{name:'Quit VirtuFold manager',exact:true})).toBeEnabled();
});
