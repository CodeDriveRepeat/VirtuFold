import {test,expect,type Page} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const host={capabilities:contracts.direct,networkModes:["Offline"],direct:true,platform:'win32',isoExample:'C:\\Users\\TomBlanchard\\Downloads\\installer.iso',machines:[],networks:[{name:'Offline',ranges:[],mode:'Offline',id:'offline'}],volumes:[],disks:[],nics:[]};
const machine={id:'demo',name:'test-machine',state:'running',media:false,disk:'/example/disk'};

async function createField(page:Page,label:string){
 const step=label==='Installer ISO'?'Installation':label==='Virtual network'?'Networking':label==='System disk (GiB)'?'Disks':'Basics';
 await page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button',{name:step,exact:true}).click();
 return page.getByLabel(label,{exact:true});
}
async function reviewButton(page:Page,name:string){await page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button',{name:'Review + create',exact:true}).click();return page.getByRole('button',{name,exact:true});}
async function openVm(page:Page){await page.getByRole('button',{name:'test-machine',exact:true}).click();}

for(const [state,managed] of [['shut off',true],['running',true],['shut off',false]] as const)test(`Linux console input update respects ownership and shutdown: ${state}/${managed}`,async({page})=>{
 let pointer=false;const updates:string[]=[];
 await page.route('**/api/**',route=>{const req=route.request(),url=req.url();
  if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(url.endsWith('/host/inventory'))return route.fulfill({json:{...host,direct:false,capabilities:contracts.libvirt,machines:managed?[]:[{...machine,state,managed:false,cpu:2,ram:2048,networks:[]}]}});
  if(req.method()==='POST'){if(url.endsWith('/configure-console')){updates.push('configure-console');pointer=true;}return route.fulfill({json:{accepted:true}});}
  return route.fulfill({json:managed?[{...machine,state,managed,remoteConsoleAvailable:true,consolePointerConfigured:pointer}]:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await openVm(page);
 const row=page.getByTestId('persistent-vm');await row.getByRole('navigation',{name:'test-machine sections'}).getByRole('button',{name:'Connect',exact:true}).click();
 const update=page.getByRole('button',{name:'Update console input (requires shutdown)',exact:true});
 if(state!=='shut off'||!managed){await expect(update).toHaveCount(0);expect(updates).toEqual([]);return;}
 await update.click();await expect(update).toHaveCount(0);expect(updates).toEqual(['configure-console']);
});

test('Linux CPU/memory and retained installer controls follow stopped state and observed settings',async({page})=>{
 let cpu=2,ram=2048,media=false;const bodies:{action:string;body:Record<string,unknown>}[]=[];
 const inventory={...host,direct:false,capabilities:contracts.libvirt,networkModes:[]};
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();
  if(url.endsWith('/host/inventory'))return route.fulfill({json:inventory});
  if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){
   const action=url.split('/').pop()!,body=req.postDataJSON();bodies.push({action,body});
   if(action==='configure'){cpu=body.cpu;ram=body.ram;}else if(action==='mount')media=true;
   return route.fulfill({json:{accepted:true}});
  }
  return route.fulfill({json:[{...machine,state:'shut off',cpu,ram,media}]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await openVm(page);
 const row=page.getByTestId('persistent-vm');await row.getByRole('button',{name:'Configuration',exact:true}).click();await row.getByText('Edit CPU and memory',{exact:true}).click();
 await row.getByLabel('Virtual CPUs',{exact:true}).fill('4');await row.getByLabel('Memory (MiB)',{exact:true}).fill('4096');
 await row.getByRole('button',{name:'Save CPU and memory',exact:true}).click();
 await expect.poll(()=>bodies.length).toBe(1);expect(bodies[0]).toEqual({action:'configure',body:{cpu:4,ram:4096}});
 await expect(row.getByLabel('Virtual CPUs',{exact:true})).toHaveValue('4');
 await row.getByRole('button',{name:'Installation media',exact:true}).click();await row.getByRole('button',{name:'Mount installer copy',exact:true}).click();
 await expect(row.getByText('shut off · ISO mounted',{exact:true})).toBeVisible();
 expect(bodies[1]).toEqual({action:'mount',body:{}});await expect(row.getByLabel('ISO to mount',{exact:true})).toHaveCount(0);
});

test('Linux settings cannot be submitted while the guest is running',async({page})=>{
 await page.route('**/api/**',route=>route.fulfill({json:route.request().url().endsWith('/host/inventory')?{...host,direct:false,capabilities:contracts.libvirt}:[{...machine,cpu:2,ram:2048}]}));
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await openVm(page);
 const row=page.getByTestId('persistent-vm');await row.getByRole('button',{name:'Configuration',exact:true}).click();await row.getByText('Edit CPU and memory',{exact:true}).click();
 await expect(row.getByRole('button',{name:'Save CPU and memory',exact:true})).toBeDisabled();
 await expect(row.getByRole('button',{name:'Mount installer copy',exact:true})).toHaveCount(0);
});
test('unknown and error states block actions and show recovery guidance',async({page})=>{
 await page.route('**/api/**',route=>route.fulfill({json:route.request().url().endsWith('/host/inventory')?host:route.request().url().endsWith('/persistent-vms')?[{...machine,state:'unknown',error:'Runtime lock requires review'}]:[]}));
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await openVm(page);
 const row=page.getByTestId('persistent-vm');await expect(row.getByRole('alert')).toContainText('Runtime lock requires review');
 await expect(row.getByRole('alert')).toContainText('Refresh VMs');
 for(const name of ['Start VM','Open console','Shut down','Remove VM'])await expect(row.getByRole('button',{name,exact:true})).toBeDisabled();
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
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await openVm(page);const row=page.getByTestId('persistent-vm');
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
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await openVm(page);await page.getByRole('button',{name:'Shut down',exact:true}).click();await expect(page.getByText('Waiting for guest state…')).toBeVisible();
 await page.getByRole('button',{name:'Settings',exact:true}).click();const before=reads;await page.waitForTimeout(1500);expect(reads).toBe(before);
});
test('recoverable removal has its own confirmed retry and no lifecycle actions',async({page})=>{
 let removed=false;const actions:string[]=[];
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/host/inventory'))return route.fulfill({json:host});if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){actions.push(url);removed=true;return route.fulfill({json:{removed:true}});}
  if(url.endsWith('/persistent-vms'))return route.fulfill({json:removed?[]:[{...machine,state:'unknown',error:'Removal interrupted',recoverableRemoval:true}]});return route.fulfill({json:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await openVm(page);const row=page.getByTestId('persistent-vm');await expect(row.getByRole('button',{name:'Reset VM',exact:true})).toBeDisabled();
 page.once('dialog',d=>d.dismiss());await row.getByRole('button',{name:'Resume removal',exact:true}).click();expect(actions).toEqual([]);
 page.once('dialog',d=>d.accept());await row.getByRole('button',{name:'Resume removal',exact:true}).click();await expect(row).toHaveCount(0);expect(actions).toHaveLength(1);expect(actions[0]).toMatch(/\/demo\/remove$/);
});

test('ISO import leaves unrelated VM shutdown available without cancelling the import',async({page})=>{
 let release!:()=>void,importStarted=false,shutdown=false,completed=false;
 const hold=new Promise<void>(resolve=>release=resolve);
 const linux={...host,capabilities:contracts.libvirt,direct:false,networks:[{id:'stable-network',name:'lab-net',active:true,ranges:[],mode:'internal'}]};
 await page.route('**/api/**',async route=>{
  const req=route.request(),url=req.url();
  if(url.endsWith('/host/inventory'))return route.fulfill({json:linux});
  if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST' && url.endsWith('/persistent-vms')){
   expect(req.postDataJSON().networkId).toBe('stable-network');
   expect(req.postDataJSON().guestProfile).toBe('linux-bios');
   importStarted=true;await hold;completed=true;return route.fulfill({json:{id:'created',outcome:'succeeded'}});
  }
  if(req.method()==='POST'){shutdown=true;return route.fulfill({json:{accepted:true,outcome:'pending'}});}
  return route.fulfill({json:[{...machine,state:shutdown?'shut off':'running'},...(completed?[{...machine,id:'created',state:'running'}]:[])]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();
 const network=await createField(page,'Virtual network');await expect(network).toHaveValue('');
 await (await createField(page,'VM name')).fill('importing');await (await createField(page,'Installer ISO')).fill('/example/linux.iso');
 await createField(page,'Virtual network');await network.selectOption('stable-network');await (await reviewButton(page,'Create and start installation')).click();
 await expect.poll(()=>importStarted).toBe(true);await expect(page.getByText('Importing ISO... Other VMs remain available.')).toBeVisible();
 await page.getByRole('button',{name:'Return to inventory',exact:true}).click();await openVm(page);const row=page.getByTestId('persistent-vm');await row.getByRole('button',{name:'Shut down',exact:true}).click();
 await expect(row.getByRole('button',{name:'Remove VM',exact:true})).toBeEnabled();expect(shutdown).toBe(true);

 release();await expect(page.getByText('Importing ISO... Other VMs remain available.',{exact:false})).toHaveCount(0);
});

test('create and start installation opens the console in order, with explicit acceleration',async({page})=>{
 const actions:string[]=[];
 const direct={...host,accelerators:[{id:'tcg',available:true,reason:'Software emulation'}]};
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();
  if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){actions.push(url.split('/').pop()!);return route.fulfill({json:{id:'created'}});}
  return route.fulfill({json:url.endsWith('/host/inventory')?direct:[{...machine,id:'created',state:'running'}]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();
 await expect((await createField(page,'Installer ISO'))).toHaveAttribute('placeholder',host.isoExample);
 await (await createField(page,'VM name')).fill('installer');await (await createField(page,'Installer ISO')).fill('C:\\ISO\\linux.iso');
 await (await createField(page,'Virtual network')).selectOption('Offline');await (await createField(page,'Accelerator')).selectOption('tcg');
 const button=(await reviewButton(page,'Create and start installation'));await button.click();
 await expect.poll(()=>actions).toEqual(['persistent-vms','start','console']);await expect(page.getByRole('heading',{name:'test-machine',exact:true})).toBeVisible();
});

test('failed startup preserves the created VM and reports the recoverable stage',async({page})=>{
 const actions:string[]=[];
 const direct={...host,accelerators:[{id:'tcg',available:true,reason:'Software emulation'}]};
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();
  if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){actions.push(url.split('/').pop()!);return url.endsWith('/start')?route.fulfill({status:500,json:{error:'Display unavailable'}}):route.fulfill({json:{id:'created'}});}
  return route.fulfill({json:url.endsWith('/host/inventory')?direct:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();
 await (await createField(page,'VM name')).fill('installer');await (await createField(page,'Installer ISO')).fill('C:\\ISO\\linux.iso');
 await (await createField(page,'Virtual network')).selectOption('Offline');await (await createField(page,'Accelerator')).selectOption('tcg');
 await (await reviewButton(page,'Create and start installation')).click();
 await expect(page.getByRole('alert')).toContainText('VM created and preserved, but startup failed');expect(actions).toEqual(['persistent-vms','start']);
});

test('Continue setup observes running state before reopening the existing installer console',async({page})=>{
 const actions:string[]=[];let started=false,reads=0,state='shut off';
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){
   const action=url.split('/').pop()!;actions.push(action);if(action==='start')started=true;if(action==='console')expect(state).toBe('running');return route.fulfill({json:{accepted:true}});
  }
  if(url.endsWith('/host/inventory'))return route.fulfill({json:host});
  if(started)state=++reads<2?'starting':'running';return route.fulfill({json:[{...machine,state,media:true}]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await openVm(page);
 const row=page.getByTestId('persistent-vm');await row.getByRole('button',{name:'Continue setup',exact:true}).click();
 await expect.poll(()=>actions).toEqual(['start','console']);await expect(row.getByRole('button',{name:'Open console',exact:true})).toBeEnabled();
});

test('double click and Open desktop use the console action; running hardware is read only',async({page})=>{
 const actions:string[]=[];
 const vm={...machine,cpu:2,ram:2048,hardware:{version:1,controller:'virtio',display:'VGA',bootOrder:'dc',nics:[{model:'e1000e',network:'Offline'}]}};
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){actions.push(url.split('/').pop()!);return route.fulfill({json:{accepted:true}});}
  return route.fulfill({json:url.endsWith('/host/inventory')?host:[vm]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await openVm(page);const row=page.getByTestId('persistent-vm');
 await row.getByRole('button',{name:'Open console',exact:true}).click();await expect.poll(()=>actions.length).toBe(1);
 await row.getByRole('button',{name:'Open desktop',exact:true}).click();await expect.poll(()=>actions.length).toBe(2);
 await row.getByRole('button',{name:'Configuration',exact:true}).click();await row.getByText('Edit hardware',{exact:true}).click();await expect(row.getByRole('button',{name:'Save hardware',exact:true})).toBeDisabled();expect(actions).toEqual(['console','console']);
});

test('Windows UEFI defaults and create-without-starting allow hardware preparation',async({page})=>{
 const actions:string[]=[],bodies:any[]=[];
 const direct={...host,firmware:{available:true,reason:'Matching firmware found'},guestRequirements:{windows11:{available:false,secureBoot:true,reason:'Installation acceptance pending'}},accelerators:[{id:'tcg',available:true,reason:'Software emulation'}]};
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){actions.push(url.split('/').pop()!);bodies.push(req.postDataJSON());return route.fulfill({json:{id:'prepared'}});}
  return route.fulfill({json:url.endsWith('/host/inventory')?direct:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();
 await (await createField(page,'Guest profile')).selectOption('windows10-uefi');
 await expect(page.getByRole('option',{name:'Windows 11 - Secure Boot / TPM 2.0',exact:true})).toBeDisabled();
 await page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button',{name:'Firmware',exact:true}).click();await page.getByRole('checkbox',{name:/Secure Boot with enrolled Microsoft keys/}).check();
 await expect((await createField(page,'Memory (MiB)'))).toHaveValue('4096');await expect((await createField(page,'System disk (GiB)'))).toHaveValue('64');
 await (await createField(page,'VM name')).fill('prepared');await (await createField(page,'Installer ISO')).fill('C:\\ISO\\windows.iso');
 await (await createField(page,'Virtual network')).selectOption('Offline');await (await createField(page,'Accelerator')).selectOption('tcg');
 const install=(await reviewButton(page,'Create and start installation')),box=await install.boundingBox();expect(box!.height).toBeLessThan(65);
 const create=(await reviewButton(page,'Create without starting'));await create.click();await expect.poll(()=>actions.length).toBe(1);await expect(page.getByRole('heading',{name:'prepared',exact:true})).toBeVisible();
 expect(actions).toEqual(['persistent-vms']);expect(bodies[0].guestProfile).toBe('windows10-uefi');expect(bodies[0].ram).toBe(4096);expect(bodies[0].secureBoot).toBe(true);
});

test('qualified Windows 11 uses mandatory Secure Boot and only its tested accelerator',async({page})=>{
 const bodies:any[]=[];
 const direct={...host,capabilities:{...host.capabilities,guestProfiles:['linux-bios','windows10-uefi','windows11']},firmware:{available:true},guestRequirements:{windows11:{available:true,secureBoot:true,reason:'Digest-bound local guest acceptance',accelerators:['whpx']}},accelerators:[{id:'whpx',available:true,reason:'Initialized'},{id:'tcg',available:true,reason:'Explicit emulation'}]};
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){bodies.push(req.postDataJSON());return route.fulfill({json:{id:'prepared'}});}
  return route.fulfill({json:url.endsWith('/host/inventory')?direct:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();
 await (await createField(page,'Guest profile')).selectOption('windows11');
 await expect((await createField(page,'Memory (MiB)'))).toHaveValue('8192');
 await expect((await createField(page,'System disk (GiB)'))).toHaveAttribute('min','64');
 await expect((await createField(page,'Accelerator')).locator('option[value=tcg]')).toBeDisabled();
 await (await createField(page,'VM name')).fill('qualified');await (await createField(page,'Installer ISO')).fill('C:\\ISO\\windows.iso');
 await (await createField(page,'Virtual network')).selectOption('Offline');await (await createField(page,'Accelerator')).selectOption('whpx');
 await (await reviewButton(page,'Create without starting')).click();await expect.poll(()=>bodies.length).toBe(1);
 expect(bodies[0]).toMatchObject({guestProfile:'windows11',secureBoot:true,cpu:4,ram:8192,size:64,accelerator:'whpx'});
});

test('VM removal explains TPM-dependent retained data and cancellation preserves the VM',async({page})=>{
 let mutations=0;
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){mutations++;return route.fulfill({json:{accepted:true}});}
  return route.fulfill({json:url.endsWith('/host/inventory')?host:[{...machine,state:'shut off'}]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await openVm(page);
 page.once('dialog',async dialog=>{expect(dialog.message()).toContain('firmware/TPM state');expect(dialog.message()).toContain('retained encrypted data disks');await dialog.dismiss();});
 await page.getByRole('button',{name:'Remove VM',exact:true}).click();await expect(page.getByTestId('persistent-vm')).toContainText('test-machine');expect(mutations).toBe(0);
});

for(const available of [true,false])test(`TPM hardware requires matching runtime availability: ${available}`,async({page})=>{
 const bodies:any[]=[];
 const inventory={...host,nativeTpm:{available,reason:available?'Native TPM 2.0 available':'Install matching native Windows runtime'}};
 const vm={...machine,state:'shut off',guestProfile:'windows10-uefi',cpu:2,ram:4096,hardware:{version:1,controller:'sata',display:'VGA',bootOrder:'dc',tpm:'none',nics:[]}};
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){bodies.push(req.postDataJSON());return route.fulfill({json:{accepted:true}});}
  return route.fulfill({json:url.endsWith('/host/inventory')?inventory:[vm]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await openVm(page);
 const row=page.getByTestId('persistent-vm');await row.getByRole('button',{name:'Configuration',exact:true}).click();await row.getByText('Edit hardware',{exact:true}).click();
 const selector=row.getByRole('combobox',{name:'Virtual TPM',exact:true});await expect(selector).toHaveValue('none');
 await expect(row.getByText(inventory.nativeTpm.reason,{exact:false})).toBeVisible();
 const option=selector.locator('option[value="tpm-crb"]');
 if(!available){await expect(option).toBeDisabled();return;}
 await expect(option).toBeEnabled();await selector.selectOption('tpm-crb');await row.getByRole('button',{name:'Save hardware',exact:true}).click();
 await expect.poll(()=>bodies.length).toBe(1);expect(bodies[0].hardware.tpm).toBe('tpm-crb');
});
for(const controller of ['nvme',undefined])test(`Windows 11 hardware retains a qualified controller: ${controller??'unqualified runtime'}`,async({page})=>{
 const vm={...machine,state:'shut off',guestProfile:'windows11',cpu:4,ram:8192,hardware:{version:1,controller:'nvme',display:'VGA',bootOrder:'c',tpm:'tpm-crb',nics:[]}};
 const inventory={...host,guestRequirements:{windows11:{available:Boolean(controller),reason:'Acceptance scope',controller}}};
 await page.route('**/api/**',route=>{const url=route.request().url();return route.fulfill({json:url.endsWith('/session')?{token:'test'}:url.endsWith('/host/inventory')?inventory:[vm]});});
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await openVm(page);
 const row=page.getByTestId('persistent-vm');await row.getByRole('button',{name:'Configuration',exact:true}).click();await row.getByText('Edit hardware',{exact:true}).click();
 const selector=row.getByRole('combobox',{name:'System disk controller',exact:true});await expect(selector).toHaveValue('nvme');
 await expect(selector.locator('option[value="nvme"]')).toBeEnabled();
 for(const other of ['sata','ide','virtio'])await expect(selector.locator(`option[value="${other}"]`)).toBeDisabled();
});
