import {test,expect,type Page} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const profile={version:1,controller:'sata',display:'VGA',bootOrder:'dc',tpm:'none',nics:[{id:'11111111-1111-4111-8111-111111111111',model:'e1000e',network:'Offline'}],disks:[],externalDisks:[]};
const managed={id:'managed',name:'Workstation',managed:true,state:'shut off',media:true,disk:'C:/VMs/disk.qcow2',cpu:2,ram:4096,guestProfile:'windows10-uefi',networks:['Offline'],hardware:profile};
const host={capabilities:contracts.direct,direct:true,machines:[managed],networkModes:['Offline','Internet (NAT)'],networks:[{id:'Offline',name:'Offline',mode:'Disconnected',ranges:[],active:true},{id:'Internet (NAT)',name:'Internet (NAT)',mode:'Per-VM NAT',ranges:[],active:true}],vnets:[],subnets:[],volumes:[],disks:[],nics:[],firmware:{available:true,reason:'Matching firmware'},nativeTpm:{available:true,reason:'Native persistent TPM'},guestRequirements:{windows11:{available:false,secureBoot:true,reason:'Combined Windows 11 guest acceptance pending'}},accelerators:[{id:'tcg',available:true,reason:'Explicit software emulation'}]};
async function step(page:Page,name:string){await page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button',{name,exact:true}).click();}
async function fixture(page:Page,options:{foreign?:boolean;startFails?:boolean}={}){
 const inventory:any=structuredClone(host),rows:any[]=[structuredClone(managed)],posts:{url:string;body:any}[]=[];
 if(options.foreign)inventory.machines.push({...managed,id:'foreign',name:'Foreign guest',managed:false,state:'running'});
 await page.route('**/api/**',route=>{
  const req=route.request(),url=new URL(req.url()).pathname;
  if(url==='/api/session')return route.fulfill({json:{token:'fixture'}});
  if(url==='/api/iso-chooser')return route.fulfill({json:{browse:{available:true,reason:'Host file dialog'},files:[{file:'C:/Downloads/installer.iso',name:'Original installer'}]}});
  if(url==='/api/iso-chooser/remember')return route.fulfill({json:{file:req.postDataJSON().file,name:'Original installer'}});
  if(url==='/api/iso-chooser/browse')return route.fulfill({json:{file:null}});
  if(url==='/api/os-library')return route.fulfill({json:{directory:'Downloads',downloads:[]}});
  if(req.method()==='POST'){
   expect(req.headers()['x-virtufold-token']).toBe('fixture');const body=req.postDataJSON();posts.push({url,body});
   if(url==='/api/persistent-vms'){rows.push({...managed,...body,id:'created',state:'shut off',hardware:body.hardware??profile});inventory.machines=rows;return route.fulfill({json:{id:'created'}});}
   if(url==='/api/vms/foreign/shutdown')inventory.machines.find((vm:any)=>vm.id==='foreign').state='shut off';
   if(url.endsWith('/start')&&options.startFails)return route.fulfill({status:500,json:{error:'Display unavailable'}});
   if(url==='/api/host/vnet'){inventory.vnets.push({id:'vnet-created',...body});return route.fulfill({json:{id:'vnet-created'}});}
   if(url==='/api/host/disk'){inventory.volumes.push({name:'data.qcow2',file:'C:/VMs/data.qcow2',size:body.size*2**30,managed:true});return route.fulfill({json:{name:'data.qcow2'}});}
   return route.fulfill({json:{accepted:true}});
  }
  return route.fulfill({json:url==='/api/host/inventory'?inventory:rows});
 });
 await page.goto('/');return {inventory,rows,posts};
}
test('one inventory supports filtering, keyboard resource opening and foreign ownership restrictions',async({page})=>{
 await fixture(page,{foreign:true});await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();
 await expect(page.getByRole('table')).toHaveCount(1);await expect(page.getByRole('button',{name:'Delete',exact:true})).toBeDisabled();
 await page.getByRole('radio',{name:'Select Foreign guest',exact:true}).check();await expect(page.getByRole('button',{name:'Delete',exact:true})).toBeDisabled();
 await page.getByLabel('Search machines').fill('Workstation');await expect(page.getByRole('button',{name:'Foreign guest',exact:true})).toHaveCount(0);
 await page.getByLabel('Search machines').fill('');const name=page.getByRole('button',{name:'Foreign guest',exact:true});await name.focus();await page.keyboard.press('Enter');
 await expect(page.getByRole('heading',{name:'Foreign guest',exact:true})).toBeFocused();await expect(page.getByRole('button',{name:'Remove VM',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Configuration',exact:true})).toHaveCount(0);
});
test('direct create persists reviewed controller, disks, NICs and TPM, then opens the created VM',async({page},info)=>{
 const {posts}=await fixture(page);await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();
 await page.getByLabel('VM name',{exact:true}).fill('Prepared');await page.getByLabel('Guest profile',{exact:true}).selectOption('windows10-uefi');await page.getByLabel('Accelerator',{exact:true}).selectOption('tcg');
 await step(page,'Disks');await page.getByRole('combobox',{name:'System disk controller',exact:true}).selectOption('nvme');await page.getByRole('button',{name:'Add data disk',exact:true}).click();await page.getByLabel('Data disk 1 (GiB)',{exact:true}).fill('2');
 await step(page,'Networking');await page.getByLabel('Virtual network',{exact:true}).selectOption('Offline');await page.getByRole('button',{name:'Add NIC',exact:true}).click();await page.getByRole('combobox',{name:'Additional NIC 1 network',exact:true}).selectOption('Internet (NAT)');
 await step(page,'Hardware');await page.getByRole('combobox',{name:'Virtual TPM',exact:true}).selectOption('tpm-crb');
 await step(page,'Installation');await page.getByRole('combobox',{name:'Use existing ISO',exact:true}).selectOption('C:/Downloads/installer.iso');
 await step(page,'Review + create');await expect(page.getByText('nvme / VGA',{exact:true})).toBeVisible();await page.screenshot({path:info.outputPath('vm-create-review.png'),fullPage:true});await page.getByRole('button',{name:'Create without starting',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Prepared',exact:true})).toBeVisible();expect(posts).toHaveLength(1);const data=posts[0].body;expect(data.hardware.controller).toBe('nvme');expect(data.hardware.tpm).toBe('tpm-crb');expect(data.hardware.disks[0].size).toBe(2);expect(data.hardware.nics.map((nic:any)=>nic.network)).toEqual(['Offline','Internet (NAT)']);expect(data.iso).toBe('C:/Downloads/installer.iso');
});
test('cancelled host browsing retains the existing ISO and a failed start opens the preserved VM',async({page})=>{
 const {posts}=await fixture(page,{startFails:true});await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByLabel('VM name',{exact:true}).fill('Preserved');await page.getByLabel('Accelerator',{exact:true}).selectOption('tcg');
 await step(page,'Networking');await page.getByLabel('Virtual network',{exact:true}).selectOption('Offline');await step(page,'Installation');const input=page.getByLabel('Installer ISO',{exact:true});await input.fill('C:/Downloads/original.iso');await page.getByRole('button',{name:'Browse',exact:true}).click();await expect(input).toHaveValue('C:/Downloads/original.iso');
 await step(page,'Review + create');await page.getByRole('button',{name:'Create and start installation',exact:true}).click();await expect(page.getByRole('heading',{name:'Preserved',exact:true})).toBeVisible();await expect(page.getByRole('alert')).toContainText('VM created and preserved');expect(posts.filter(post=>post.url==='/api/persistent-vms')).toHaveLength(1);
});
test('VNet and disk create flows open their resource details',async({page})=>{
 await fixture(page);await page.getByRole('button',{name:'Virtual Networks',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByLabel('VNet name',{exact:true}).fill('Lab');await page.getByLabel('VNet address space (CIDR)',{exact:true}).fill('10.40.0.0/16');await page.getByRole('button',{name:'Create VNet',exact:true}).click();await expect(page.getByRole('heading',{name:'Lab',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Disks',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByLabel('Capacity (GiB)',{exact:true}).fill('4');await page.getByRole('button',{name:'Create data disk',exact:true}).click();await expect(page.getByRole('heading',{name:'data.qcow2',exact:true})).toBeVisible();await expect(page.getByText('4.00 GiB',{exact:true})).toBeVisible();
});
test('resource pages reflow and preserve focus in all themes',async({page},info)=>{
 await fixture(page);await page.setViewportSize({width:1280,height:900});await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.screenshot({path:info.outputPath('vm-inventory.png'),fullPage:true});await page.getByRole('button',{name:'Workstation',exact:true}).click();await page.screenshot({path:info.outputPath('vm-overview.png'),fullPage:true});
 for(const theme of ['Light','High contrast','Dark']){await page.getByRole('button',{name:'Choose theme',exact:true}).click();await page.locator('.theme-options').getByRole('button',{name:theme,exact:true}).click();await expect(page.getByRole('button',{name:'Choose theme',exact:true})).toBeFocused();}
 await page.setViewportSize({width:390,height:844});await expect(page.getByRole('heading',{name:'Workstation',exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);await page.screenshot({path:info.outputPath('vm-mobile.png'),fullPage:true});
});

test('blade menu groups collapse, search and inventory double-click use real local actions',async({page})=>{
 const {rows,inventory,posts}=await fixture(page);rows[0].state='running';inventory.machines=rows;
 await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('cell',{name:'running',exact:true}).dblclick();await expect.poll(()=>posts.length).toBe(1);expect(posts[0].url).toBe('/api/persistent-vms/managed/console');
 await page.getByRole('button',{name:'Workstation',exact:true}).click();const menu=page.getByRole('navigation',{name:'Workstation sections'});
 await menu.locator('summary').filter({hasText:'Settings'}).click();await expect(menu.getByRole('button',{name:'Configuration',exact:true})).toBeHidden();await menu.locator('summary').filter({hasText:'Settings'}).click();
 await page.getByLabel('Search VM menu',{exact:true}).fill('Operating');await expect(menu.getByRole('button',{name:'Configuration',exact:true})).toHaveCount(0);await menu.getByRole('button',{name:'Operating system',exact:true}).click();await expect(page.getByText("The guest profile describes configured hardware.",{exact:false})).toBeVisible();
});

test('foreign guest power observations are replaced by fresh host inventory',async({page})=>{
 const {inventory}=await fixture(page,{foreign:true});await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Foreign guest',exact:true}).click();
 await page.getByRole('button',{name:'Shut down',exact:true}).click();await expect(page.getByRole('button',{name:'Start VM',exact:true})).toBeEnabled();
 inventory.machines.find((vm:any)=>vm.id==='foreign').state='running';await page.getByRole('button',{name:'Refresh host',exact:true}).click();await expect(page.getByRole('button',{name:'Start VM',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Open console',exact:true})).toBeEnabled();
});
