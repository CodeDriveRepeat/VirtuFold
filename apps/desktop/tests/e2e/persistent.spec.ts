import {test,expect} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const host={capabilities:contracts.direct,networkModes:["Offline"],direct:true,machines:[],networks:[{name:'Offline',ranges:[],mode:'Offline',id:'offline'}],volumes:[],disks:[],nics:[]};
const machine={id:'demo',name:'test-machine',state:'running',media:false,disk:'/example/disk'};
test('unknown and error states block actions and show recovery guidance',async({page})=>{
 await page.route('**/api/**',route=>route.fulfill({json:route.request().url().endsWith('/host/inventory')?host:route.request().url().endsWith('/persistent-vms')?[{...machine,state:'unknown',error:'Runtime lock requires review'}]:[]}));
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();
 const row=page.getByTestId('persistent-vm');await expect(row.getByRole('alert')).toContainText('Runtime lock requires review');
 await expect(row.getByRole('alert')).toContainText('Refresh VMs');
 for(const button of await row.getByRole('button').all())await expect(button).toBeDisabled();
});
test('shutdown polls until guest stops and does not enable removal early',async({page})=>{
 let posted=false,reads=0;
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();
  if(url.endsWith('/host/inventory'))return route.fulfill({json:host});
  if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){posted=true;return route.fulfill({json:{accepted:true}});}
  if(url.endsWith('/persistent-vms'))return route.fulfill({json:[{...machine,state:posted&&++reads>=3?'shut off':'running'}]});
  return route.fulfill({json:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();const row=page.getByTestId('persistent-vm');
 await row.getByRole('button',{name:'Shut down',exact:true}).click();
 await expect(page.getByText('Waiting for guest state…')).toBeVisible();await expect(row.getByRole('button',{name:'Shut down',exact:true})).toBeDisabled();
 await expect(row.getByRole('button',{name:'Remove VM',exact:true})).toBeEnabled({timeout:7000});expect(reads).toBeGreaterThanOrEqual(3);
});
test('leaving VM page cancels pending polling',async({page})=>{
 let posted=false,reads=0;
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/host/inventory'))return route.fulfill({json:host});
  if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){posted=true;return route.fulfill({json:{accepted:true}});}
  if(url.endsWith('/persistent-vms')){if(posted)reads++;return route.fulfill({json:[machine]});}return route.fulfill({json:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Shut down',exact:true}).click();await expect(page.getByText('Waiting for guest state…')).toBeVisible();
 await page.getByRole('button',{name:'Settings',exact:true}).click();const before=reads;await page.waitForTimeout(1500);expect(reads).toBe(before);
});
test('recoverable removal has its own confirmed retry and no lifecycle actions',async({page})=>{
 let removed=false;const actions:string[]=[];
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/host/inventory'))return route.fulfill({json:host});if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){actions.push(url);removed=true;return route.fulfill({json:{removed:true}});}
  if(url.endsWith('/persistent-vms'))return route.fulfill({json:removed?[]:[{...machine,state:'unknown',error:'Removal interrupted',recoverableRemoval:true}]});return route.fulfill({json:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();const row=page.getByTestId('persistent-vm');await expect(row.getByRole('button',{name:'Reset VM',exact:true})).toBeDisabled();
 page.once('dialog',d=>d.dismiss());await row.getByRole('button',{name:'Resume removal',exact:true}).click();expect(actions).toEqual([]);
 page.once('dialog',d=>d.accept());await row.getByRole('button',{name:'Resume removal',exact:true}).click();await expect(row).toHaveCount(0);expect(actions).toHaveLength(1);expect(actions[0]).toMatch(/\/demo\/remove$/);
});

test('ISO import leaves unrelated VM shutdown available without cancelling the import',async({page})=>{
 let release!:()=>void,importStarted=false,shutdown=false;
 const hold=new Promise<void>(resolve=>release=resolve);
 const linux={...host,capabilities:contracts.libvirt,direct:false,networks:[{id:'stable-network',name:'lab-net',active:true,ranges:[],mode:'internal'}]};
 await page.route('**/api/**',async route=>{
  const req=route.request(),url=req.url();
  if(url.endsWith('/host/inventory'))return route.fulfill({json:linux});
  if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST' && url.endsWith('/persistent-vms')){
   expect(req.postDataJSON().networkId).toBe('stable-network');
   expect(req.postDataJSON().guestProfile).toBe('linux-bios');
   importStarted=true;await hold;return route.fulfill({json:{outcome:'succeeded'}});
  }
  if(req.method()==='POST'){shutdown=true;return route.fulfill({json:{accepted:true,outcome:'pending'}});}
  return route.fulfill({json:[{...machine,state:shutdown?'shut off':'running'}]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();
 const network=page.locator('.persistent select[name=network]');await expect(network).toHaveValue('');
 await page.getByLabel('VM name',{exact:true}).fill('importing');await page.getByLabel('Installer ISO',{exact:true}).fill('/example/linux.iso');
 await network.selectOption('stable-network');await page.getByRole('button',{name:'Create persistent VM',exact:true}).click();
 await expect.poll(()=>importStarted).toBe(true);await expect(page.getByText('Importing ISO… Other VMs remain available.')).toBeVisible();
 const row=page.getByTestId('persistent-vm');await row.getByRole('button',{name:'Shut down',exact:true}).click();
 await expect(row.getByRole('button',{name:'Remove VM',exact:true})).toBeEnabled();expect(shutdown).toBe(true);
 await expect(page.getByRole('button',{name:'Create persistent VM',exact:true})).toBeDisabled();
 release();await expect(page.getByRole('button',{name:'Create persistent VM',exact:true})).toBeEnabled();
});
