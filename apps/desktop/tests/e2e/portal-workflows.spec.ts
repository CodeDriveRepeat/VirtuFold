import {test,expect,type Page} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',snapshotId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const machine={id,name:'Ubuntu-Development',state:'shut off',managed:true,cpu:2,ram:2048,media:false,disk:'/synthetic/disk.qcow2',networks:[]};
const host={capabilities:contracts.direct,direct:true,platform:'linux',accelerators:[{id:'tcg',available:true}],machines:[machine],networks:[],networkModes:['Offline'],volumes:[],disks:[],nics:[],vnets:[],subnets:[]};
async function fixture(page:Page){
 const posts:{action:string;body:any}[]=[];
 await page.route('**/api/**',route=>{
  const req=route.request(),action=req.url().split('/').pop()!;
  if(action==='session')return route.fulfill({json:{token:'synthetic'}});
  if(action==='inventory')return route.fulfill({json:host});
  if(req.method()==='POST'){posts.push({action,body:req.postDataJSON()});return route.fulfill({json:{id}});}
  if(action==='snapshots')return route.fulfill({json:[]});
  return route.fulfill({json:[machine]});
 });
 await page.goto('/');return posts;
}
async function importSource(page:Page,file='/source/guest.vhdx'){
 await page.getByLabel('Source file on host',{exact:true}).fill(file);await page.getByLabel('Imported VM name',{exact:true}).fill('Imported');await page.getByRole('button',{name:'Next',exact:true}).click();
}
test('dashboard actions open the intended workflow and inventory resources open their own blade',async({page})=>{
 await fixture(page);await page.getByRole('button',{name:'Create a VM',exact:true}).click();await expect(page.getByRole('heading',{name:'Create a virtual machine',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Local workstation',exact:true}).click();await page.getByRole('button',{name:'Import a VM',exact:true}).click();await expect(page.getByRole('heading',{name:'Import a virtual machine',exact:true})).toBeFocused();
 await page.getByRole('button',{name:'Close resource blade',exact:true}).click();await page.getByRole('button',{name:'Local workstation',exact:true}).click();await page.getByRole('button',{name:machine.name,exact:true}).click();await expect(page.getByTestId('persistent-vm').getByRole('heading',{name:machine.name,exact:true})).toBeVisible();
 await page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Virtual Machines',exact:true}).click();await expect(page.getByRole('heading',{name:'Virtual machines',exact:true})).toBeVisible();
});
test('import steps retain input, require source confirmation, and review .vbox supplied settings honestly',async({page})=>{
 const posts=await fixture(page);await page.getByRole('button',{name:'Import a VM',exact:true}).click();
 await page.getByRole('button',{name:'Next',exact:true}).click();await expect(page.getByLabel('Source file on host',{exact:true})).toBeFocused();
 await page.getByLabel('Source file on host',{exact:true}).fill('/source/guest.vhdx');await page.getByLabel('Imported VM name',{exact:true}).fill('Not valid!');await page.getByRole('button',{name:'Next',exact:true}).click();await expect(page.getByLabel('Imported VM name',{exact:true})).toBeFocused();
 await importSource(page);await page.locator('.import-form').getByLabel('Virtual CPUs',{exact:true}).fill('4');await page.getByLabel('Import accelerator',{exact:true}).selectOption('tcg');
 await page.getByRole('button',{name:'Previous',exact:true}).click();await expect(page.getByLabel('Source file on host',{exact:true})).toHaveValue('/source/guest.vhdx');await page.getByRole('button',{name:'Next',exact:true}).click();await expect(page.locator('.import-form').getByLabel('Virtual CPUs',{exact:true})).toHaveValue('4');
 await page.getByRole('button',{name:'Next',exact:true}).click();await expect(page.getByText('4 vCPU / 2048 MiB',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Import a copy',exact:true}).click();expect(posts).toHaveLength(0);
 await page.getByRole('navigation',{name:'Import VM steps'}).getByRole('button',{name:'Source',exact:false}).click();await page.getByLabel('Source file on host',{exact:true}).fill('/source/guest.vbox');await page.getByRole('button',{name:'Next',exact:true}).click();await expect(page.locator('.import-form').getByLabel('Virtual CPUs',{exact:true})).toBeHidden();
 await page.getByRole('button',{name:'Next',exact:true}).click();await expect(page.getByText('From source definition',{exact:true})).toBeVisible();await page.getByLabel('I have fully shut down').check();await page.getByRole('button',{name:'Import a copy',exact:true}).click();
 await expect(page.getByText('Import completed. Review Configuration before starting your VM.',{exact:true})).toBeVisible();expect(posts[0].body.file).toBe('/source/guest.vbox');expect(posts[0].body.sourceStopped).toBe(true);expect(posts[0].body.cpu).toBeNull();
});
test('an active import stays visible and prevents accidental SPA navigation',async({page})=>{
 await fixture(page);let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});let started=false;
 await page.route('**/api/persistent-vms/import',async route=>{started=true;await gate;await route.fulfill({json:{id}});});
 await page.getByRole('button',{name:'Import a VM',exact:true}).click();await importSource(page);await page.getByLabel('Import accelerator',{exact:true}).selectOption('tcg');await page.getByRole('button',{name:'Next',exact:true}).click();await page.getByLabel('I have fully shut down').check();await page.getByRole('button',{name:'Import a copy',exact:true}).click();
 await expect.poll(()=>started).toBe(true);await expect(page.getByRole('button',{name:'Importing…',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Close resource blade',exact:true})).toBeDisabled();await expect(page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Settings',exact:true})).toBeDisabled();await expect(page.getByText('A VM operation is in progress on this host.',{exact:false})).toBeVisible();
 release();await expect(page.getByTestId('persistent-vm')).toBeVisible();await expect(page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Settings',exact:true})).toBeEnabled();
});
test('snapshot loading, failure, refresh recovery and powered-off guidance are distinct',async({page})=>{
 await fixture(page);let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});let failed=true;
 await page.route('**/api/persistent-vms/*/snapshots',async route=>{await gate;return failed?route.fulfill({status:500,json:{error:'Synthetic inventory failure'}}):route.fulfill({json:[{id:snapshotId,name:'Before update',createdAt:'2026-12-23T00:00:00Z'}]});});
 await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:machine.name,exact:true}).click();await page.getByRole('button',{name:'Snapshots',exact:true}).click();await expect(page.getByText('Loading snapshots…',{exact:true})).toBeVisible();await expect(page.getByText('No snapshots.',{exact:true})).toHaveCount(0);
 release();await expect(page.getByRole('alert')).toContainText('Synthetic inventory failure');await expect(page.getByText('Unavailable',{exact:true})).toBeVisible();failed=false;await page.getByRole('button',{name:'Refresh snapshots',exact:true}).click();await expect(page.getByRole('cell',{name:'Before update',exact:true})).toBeVisible();await expect(page.getByRole('alert')).toHaveCount(0);
});
for(const theme of ['dark','light','contrast'])test(`portal import and snapshots reflow at 320px in ${theme}`,async({page})=>{
 await page.addInitScript(theme=>localStorage.setItem('virtufold-preview-theme',theme),theme);await page.setViewportSize({width:320,height:900});await fixture(page);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);await page.getByRole('button',{name:'Import a VM',exact:true}).click();await expect(page.getByRole('heading',{name:'Import a virtual machine',exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
 await importSource(page);await page.getByLabel('Import accelerator',{exact:true}).selectOption('tcg');await page.getByRole('button',{name:'Next',exact:true}).click();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);await page.getByLabel('I have fully shut down').check();await page.getByRole('button',{name:'Import a copy',exact:true}).click();await page.getByRole('button',{name:'Snapshots',exact:true}).click();await expect(page.getByText('No snapshots.',{exact:true})).toBeVisible();expect((await page.getByRole('button',{name:'Create snapshot',exact:true}).boundingBox())!.width).toBeGreaterThanOrEqual(140);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('unsaved imports use the same discard confirmation for shell and blade navigation',async({page})=>{
 await fixture(page);await page.getByRole('button',{name:'Import a VM',exact:true}).click();await page.getByLabel('Source file on host',{exact:true}).fill('/source/retained.vhdx');
 for(const control of [page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Settings',exact:true}),page.getByRole('button',{name:'Local workstation',exact:true}),page.getByRole('button',{name:'Close resource blade',exact:true})]){
  page.once('dialog',d=>d.dismiss());await control.click();await expect(page.getByLabel('Source file on host',{exact:true})).toHaveValue('/source/retained.vhdx');
 }
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Close resource blade',exact:true}).click();await expect(page.getByRole('heading',{name:'Virtual machines',exact:true})).toBeVisible();
});
test('failed imports retain review values and focus a useful correction message',async({page})=>{
 await fixture(page);await page.route('**/api/persistent-vms/import',r=>r.fulfill({status:400,json:{error:'Synthetic source disk is locked. Shut down the source VM.'}}));
 await page.getByRole('button',{name:'Import a VM',exact:true}).click();await importSource(page);await page.getByLabel('Import accelerator',{exact:true}).selectOption('tcg');await page.getByRole('button',{name:'Next',exact:true}).click();await page.getByLabel('I have fully shut down').check();await page.getByRole('button',{name:'Import a copy',exact:true}).click();
 await expect(page.getByRole('alert')).toBeFocused();await expect(page.getByRole('alert')).toContainText('Shut down the source VM');await expect(page.locator('.import-form').getByText('2 vCPU / 2048 MiB',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Previous',exact:true}).click();await expect(page.getByLabel('Import accelerator',{exact:true})).toHaveValue('tcg');await page.getByRole('button',{name:'Previous',exact:true}).click();await expect(page.getByLabel('Source file on host',{exact:true})).toHaveValue('/source/guest.vhdx');
});

test('keyboard skip link moves focus into the workspace',async({page})=>{
 await fixture(page);await expect(page.getByRole('heading',{name:'VM overview',exact:true})).toBeVisible();await page.keyboard.press('Tab');await expect(page.getByRole('link',{name:'Skip to workspace',exact:true})).toBeFocused();await page.keyboard.press('Enter');await expect(page.locator('#workspace')).toBeFocused();
});
