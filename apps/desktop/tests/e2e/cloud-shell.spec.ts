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
 await page.getByLabel('Sample configuration').selectOption('network-only');await page.getByRole('button',{name:'Start terminal',exact:true}).click();await expect(page.getByText('OpenTofu could not start',{exact:false})).toBeVisible();expect(posts).toEqual([{sample:'network-only'}]);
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
 const devices=page.getByLabel('Sample configuration').locator('option[value="vm-with-devices"]');if(backend==='direct')await expect(devices).toBeEnabled();else await expect(devices).toBeDisabled();
 if(backend==='direct'){await expect(option).toBeEnabled();await page.getByLabel('Sample configuration').selectOption('two-vm-lab');await expect(page.getByLabel('Sample configuration')).toHaveValue('two-vm-lab')}
 else await expect(option).toBeDisabled();
 await expect(page.locator('.xterm')).toHaveCount(0);
});

test('managed OpenTofu requires apply confirmation and retains stale-plan feedback across status refresh',async({page})=>{
 let applies=0,statusReads=0;const job={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',action:'plan',status:'succeeded',hasChanges:true,log:'Plan complete',changes:[{address:'virtufold_vm.lab',actions:['delete','create']}]};
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();
  if(url.endsWith('/session'))return route.fulfill({json:{token:'synthetic'}});
  if(url.endsWith('/shell/open'))return route.fulfill({json:{workspace:'/synthetic/lab',workspaceId:'network-only-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',socket:null,providerAvailable:true,tofuAvailable:true}});
  if(url.endsWith('/iac/workspaces'))return route.fulfill({json:{workspaces:[]}});
  if(url.endsWith('/iac/status')){statusReads++;return route.fulfill({json:{job}});}
  if(url.endsWith('/iac/run')){applies++;return route.fulfill({status:409,json:{error:'Configuration changed since this plan. Create a fresh plan'}});}
  if(url.endsWith('/inventory'))return route.fulfill({json:{capabilities:contracts.direct,machines:[],networks:[],volumes:[],disks:[],nics:[]}});
  return route.fulfill({json:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'OpenTofu automation',exact:true}).click();await page.getByRole('button',{name:'Open workspace',exact:true}).click();
 await expect(page.getByRole('cell',{name:'delete → create',exact:true})).toBeVisible();page.once('dialog',dialog=>dialog.dismiss());await page.getByRole('button',{name:'Apply reviewed plan',exact:true}).click();expect(applies).toBe(0);
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Apply reviewed plan',exact:true}).click();await expect(page.getByRole('alert').filter({hasText:'Configuration changed since this plan'})).toBeVisible();const reads=statusReads;await expect.poll(()=>statusReads).toBeGreaterThan(reads);await expect(page.getByRole('alert').filter({hasText:'Configuration changed since this plan'})).toBeVisible();expect(applies).toBe(1);
});


test('independent-device sample accepts ISO settings and opens without a host shell',async({page})=>{
 const opens:any[]=[];
 await page.route('**/api/**',route=>{
  const request=route.request(),url=request.url();
  if(url.endsWith('/session'))return route.fulfill({json:{token:'synthetic'}});
  if(url.endsWith('/shell/open')){opens.push(request.postDataJSON());return route.fulfill({json:{workspace:'/synthetic/devices',workspaceId:'vm-with-devices-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',socket:null,providerAvailable:true,tofuAvailable:true}});}
  if(url.endsWith('/iac/workspaces'))return route.fulfill({json:{workspaces:[]}});
  if(url.endsWith('/iac/status'))return route.fulfill({json:{job:null}});
  if(url.endsWith('/inventory'))return route.fulfill({json:{capabilities:contracts.direct,machines:[],networks:[],volumes:[],disks:[],nics:[]}});
  return route.fulfill({json:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'OpenTofu automation',exact:true}).click();await page.getByLabel('Sample configuration').selectOption('vm-with-devices');await page.getByLabel('Host ISO path',{exact:true}).fill('/tmp/lab.iso');await page.getByRole('button',{name:'Open workspace',exact:true}).click();await expect(page.getByRole('region',{name:'OpenTofu workspace'})).toBeVisible();expect(opens).toEqual([{terminal:false,sample:'vm-with-devices',variables:{accelerator:'tcg',iso_path:'/tmp/lab.iso'}}]);await expect(page.locator('.xterm')).toHaveCount(0);
});
