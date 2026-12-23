import {test,expect} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
test('Terminal requires explicit start, retains connection when collapsed and confirms close',async({page})=>{
 let posts:any[]=[];let closed=false;
 await page.route('**/api/**',route=>{
  const req=route.request();
  if(req.url().endsWith('/session'))return route.fulfill({json:{token:'synthetic'}});
  if(req.url().endsWith('/shell/open')){posts.push(req.postDataJSON());return route.fulfill({json:{workspace:'/synthetic/lab',workspaceId:'network-only-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',socket:'/api/shell/socket?ticket=synthetic',providerAvailable:true,tofuAvailable:false}});}
  if(req.url().endsWith('/inventory'))return route.fulfill({json:{capabilities:contracts.direct,machines:[],networks:[],volumes:[],disks:[],nics:[]}});
  return route.fulfill({json:[]});
 });
 await page.routeWebSocket('**/api/shell/socket*',ws=>{ws.send('Synthetic shell ready\r\n');ws.onClose(()=>{closed=true;});});
 await page.goto('/');const trigger=page.getByRole('button',{name:'Open terminal',exact:true});await expect(trigger).toHaveAttribute('title','Open terminal');await expect(trigger).toHaveText('');const bounds=await trigger.boundingBox();expect(bounds!.width).toBeGreaterThanOrEqual(40);expect(bounds!.height).toBeGreaterThanOrEqual(40);await trigger.click();await expect(page.getByRole('region',{name:'Terminal'})).toBeVisible();await expect(page.locator('#local-terminal-title')).toBeFocused();expect(posts).toHaveLength(0);
 await page.getByLabel('Sample configuration').selectOption('network-only');await page.getByRole('button',{name:'Start terminal',exact:true}).click();await expect(page.getByText('Install OpenTofu on this host',{exact:false})).toBeVisible();expect(posts).toEqual([{sample:'network-only'}]);
 await expect(page.locator('.xterm')).toBeVisible();await page.getByRole('button',{name:'Collapse terminal',exact:true}).click();await expect(page.locator('.shell-screen')).toBeHidden();expect(closed).toBe(false);await page.getByRole('button',{name:'Expand terminal',exact:true}).click();await expect(page.locator('.shell-screen')).toBeVisible();
 page.once('dialog',dialog=>dialog.dismiss());await page.getByRole('button',{name:'Close terminal',exact:true}).click();await expect(page.getByRole('region',{name:'Terminal'})).toBeVisible();
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Close terminal',exact:true}).click();await expect(page.getByRole('region',{name:'Terminal'})).toHaveCount(0);await expect(page.getByRole('button',{name:'Open terminal',exact:true})).toBeFocused();
});
test('owner authorization failure is visible and does not create a terminal',async({page})=>{
 await page.route('**/api/**',route=>route.request().url().endsWith('/session')?route.fulfill({json:{token:'synthetic'}}):route.request().url().endsWith('/shell/open')?route.fulfill({status:403,json:{error:'Only the local owner may open the terminal.'}}):route.fulfill({json:{machines:[],networks:[],volumes:[],disks:[],nics:[]}}));
 await page.goto('/');await page.getByRole('button',{name:'Open terminal',exact:true}).click();await page.getByRole('button',{name:'Start terminal',exact:true}).click();await expect(page.getByRole('alert').filter({hasText:'Only the local owner'})).toBeVisible();await expect(page.locator('.xterm')).toHaveCount(0);
});
for(const backend of ['direct','libvirt'] as const)test(`automated lab sample follows ${backend} OS setup capability`,async({page})=>{
 await page.route('**/api/**',route=>route.request().url().endsWith('/inventory')?route.fulfill({json:{capabilities:contracts[backend],machines:[],networks:[],volumes:[],disks:[],nics:[]}}):route.fulfill({json:[]}));
 await page.goto('/');await page.getByRole('button',{name:'Open terminal',exact:true}).click();
 const option=page.getByLabel('Sample configuration').locator('option[value="two-vm-lab"]');
 if(backend==='direct'){await expect(option).toBeEnabled();await page.getByLabel('Sample configuration').selectOption('two-vm-lab');await expect(page.getByLabel('Sample configuration')).toHaveValue('two-vm-lab')}
 else await expect(option).toBeDisabled();
 await expect(page.locator('.xterm')).toHaveCount(0);
});
