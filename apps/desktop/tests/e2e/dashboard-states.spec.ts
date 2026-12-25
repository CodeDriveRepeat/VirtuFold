import {test,expect,type Page} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};

const host={capabilities:contracts.direct,machines:[],networks:[],disks:[],volumes:[],nics:[]};
async function inventory(page:Page){
 await page.route('**/api/**',route=>route.fulfill({json:host}));
 await page.goto('/');
}

test('an unavailable host offers recovery without implying an empty inventory',async({page})=>{
 let failed=true;
 await page.route('**/api/**',route=>failed?route.fulfill({status:503,json:{error:'Local service stopped'}}):route.fulfill({json:host}));
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Workspace unavailable',exact:true})).toBeVisible();
 await expect(page.getByText('Loading your workspace',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Host summary',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Virtual machines — Host unavailable',exact:true})).toBeDisabled();
 failed=false;
 await page.getByRole('button',{name:'Retry connection',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Your workspace starts here',exact:true})).toBeVisible();
 await expect(page.locator('.inventory-notice')).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Workspace unavailable',exact:true})).toHaveCount(0);
});

test('refresh progress retains the inventory and identifies stale data on failure',async({page})=>{
 const machine={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'Development',state:'shut off',cpu:2,ram:2048,networks:[]};
 let fail=false,release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/api/**',async route=>{
  if(fail){await gate;return route.fulfill({status:503,json:{error:'Service disconnected'}});}
  return route.fulfill({json:{...host,machines:[machine]}});
 });
 await page.goto('/');
 await expect(page.getByRole('button',{name:'Development',exact:true})).toBeVisible();
 fail=true;
 await page.getByRole('button',{name:'Refresh host',exact:true}).click();
 await expect(page.getByRole('button',{name:'Refreshing…',exact:true})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Development',exact:true})).toBeVisible();
 release();
 await expect(page.locator('.inventory-notice')).toContainText('Showing the last successful inventory');
 await expect(page.getByRole('button',{name:'Virtual machines 1 Last known inventory',exact:true})).toBeEnabled();
 await expect(page.getByRole('button',{name:'Development',exact:true})).toBeVisible();
});

test('first-use actions open the create, import and network workflows',async({page})=>{
 await inventory(page);
 await expect(page.locator('.resource-table')).toHaveCount(0);
 const workflow=page.getByRole('region',{name:'Your VM workflow'});
 await workflow.getByRole('button',{name:'Create a virtual machine',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Create a virtual machine',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Local workstation',exact:true}).click();
 await workflow.getByRole('button',{name:'Manage virtual machines',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Virtual machines',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Local workstation',exact:true}).click();
 await workflow.getByRole('button',{name:'Restore a VM backup',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Restore a virtual machine',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Local workstation',exact:true}).click();
 await workflow.getByRole('button',{name:'Open VM automation terminal',exact:true}).click();
 await expect(page.getByRole('region',{name:'Terminal',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Close terminal',exact:true}).click();
 await page.getByRole('button',{name:'Create your first VM',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Create a virtual machine',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Local workstation',exact:true}).click();
 await page.getByRole('button',{name:'Import an existing VM',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Import a virtual machine',exact:true})).toBeFocused();
 await page.getByRole('button',{name:'Local workstation',exact:true}).click();
 await page.getByRole('button',{name:'Explore virtual networks',exact:true}).click();
 await expect(page.locator('.breadcrumbs')).toContainText('Virtual Networks');
});

for(const theme of ['dark','light','contrast'])test(`dashboard actions and recovery reflow at 320px in ${theme}`,async({page})=>{
 await page.addInitScript(theme=>localStorage.setItem('virtufold-preview-theme',theme),theme);
 await page.setViewportSize({width:320,height:900});
 await inventory(page);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
 for(const name of ['Create your first VM','Import an existing VM','Explore virtual networks']){
  const box=await page.getByRole('button',{name,exact:true}).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(320);
 }
 await page.route('**/api/**',route=>route.fulfill({status:503,json:{error:'Synthetic disconnected host'}}));
 await page.getByRole('button',{name:'Refresh host',exact:true}).click();
 await expect(page.getByRole('button',{name:'Retry connection',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
