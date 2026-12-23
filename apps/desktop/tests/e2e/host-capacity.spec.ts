import {test,expect} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const GiB=2**30;
test('dashboard budgets and validated host reserve settings retain errors and refresh after save',async({page})=>{
 let reserve={memoryMiB:2048,cpuThreads:1,diskGiB:5},saves=0,fail=true;
 await page.route('**/api/**',route=>{
  const req=route.request();
  if(req.url().endsWith('/session'))return route.fulfill({json:{token:'synthetic'}});
  if(req.url().endsWith('/reserve')){
   expect(req.headers()['x-virtufold-token']).toBe('synthetic');saves++;
   if(fail)return route.fulfill({status:409,json:{error:'Synthetic settings write failed'}});
   reserve=req.postDataJSON();return route.fulfill({json:reserve});
  }
  return route.fulfill({json:{capabilities:contracts.direct,machines:[],networks:[],disks:[],volumes:[],nics:[],capacity:{checkedAt:'2026-12-23T12:00:00Z',reserve,problems:[],cpu:{total:8,assigned:2,budget:6-reserve.cpuThreads},memory:{totalBytes:16*GiB,availableBytes:10*GiB,assignedBytes:2*GiB,budgetBytes:8*GiB-reserve.memoryMiB*2**20},storage:{location:'Synthetic',totalBytes:100*GiB,availableBytes:50*GiB,budgetBytes:(50-reserve.diskGiB)*GiB}}}});
 });
 await page.goto('/');await expect(page.getByText('5 logical CPUs',{exact:true})).toBeVisible();await expect(page.getByText('6.0 GiB',{exact:true})).toBeVisible();
 await page.getByRole('navigation').getByRole('button',{name:'Settings',exact:true}).click();
 const memory=page.getByLabel('Host memory reserve (MiB)');await memory.fill('0');await page.getByRole('button',{name:'Save host reserve'}).click();expect(saves).toBe(0);
 await memory.fill('4096');await page.getByRole('button',{name:'Save host reserve'}).click();await expect(page.getByRole('alert').filter({hasText:'Synthetic settings write failed'})).toBeVisible();await expect(memory).toHaveValue('4096');
 fail=false;await page.getByRole('button',{name:'Save host reserve'}).click();await expect(page.getByRole('status')).toHaveText('Host reserve saved.');await expect(page.getByText('4096 MiB reserved for host')).toBeVisible();
 await page.setViewportSize({width:320,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
