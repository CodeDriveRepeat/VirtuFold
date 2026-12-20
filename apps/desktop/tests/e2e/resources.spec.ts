import { test, expect } from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const inventory={capabilities:contracts.libvirt,machines:[],networks:[],disks:[],volumes:[],nics:[]};
for (const kind of ['network','disk']) {
 test(`${kind}: create, cancel removal, confirm removal`,async({page})=>{
  let rows: object[]=[];const mutations:string[]=[];
  await page.route('**/api/**',async route=>{
   const req=route.request(), method=req.method();
   if(req.url().endsWith('/host/inventory'))return route.fulfill({json:inventory});
   if(req.url().endsWith('/session')) return route.fulfill({json:{token:'test-token'}});
   if(method!=='GET') {expect(req.headers()['x-virtufold-token']).toBe('test-token');mutations.push(method);}
   if(method==='POST')rows=[{id:'test-id',name:'temporary-test',detail:'Isolated test resource'}];
   if(method==='DELETE')rows=[];
   return route.fulfill({json:method==='GET'?rows:{ok:true}});
  });
  await page.goto('/');await page.getByRole('button',{name:kind==='network'?'Virtual Networks':'Disks',exact:true}).click();
  await page.getByRole('button',{name:`Create temporary ${kind}`,exact:true}).click();await expect(page.getByText('temporary-test',{exact:true})).toBeVisible();
  page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:`Remove temporary ${kind}`,exact:true}).click();expect(mutations).toEqual(['POST']);
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:`Remove temporary ${kind}`,exact:true}).click();await expect(page.getByText('temporary-test',{exact:true})).toHaveCount(0);expect(mutations).toEqual(['POST','DELETE']);
 });
}
test('failed inventory refresh displays error without crashing',async({page})=>{
 let gets=0;
 await page.route('**/api/**',route=>{
  if(route.request().url().endsWith('/host/inventory'))return route.fulfill({json:inventory});
  if(route.request().url().endsWith('/session'))return route.fulfill({json:{token:'test'}});
  gets++;return route.fulfill(gets===1?{json:[]}:{status:500,json:{error:'Inventory unavailable'}});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Networks',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Inventory unavailable');await expect(page.getByRole('button',{name:'Create temporary network',exact:true})).toBeEnabled();
});
