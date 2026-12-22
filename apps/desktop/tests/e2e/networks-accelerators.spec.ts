import {test,expect} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const inventory={capabilities:contracts.libvirt,machines:[],networks:[],volumes:[],disks:[],nics:['eth0'],vnets:[{id:'parent',name:'Lab',cidr:'10.40.0.0/16'}],subnets:[] as object[]};
test('subnet creation sends explicit parent and confirms only owned removal',async({page})=>{
 const host=structuredClone(inventory),posts:{action:string;body:any}[]=[];
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST') {const action=url.split('/').pop()!,body=req.postDataJSON();posts.push({action,body});if(action==='subnet')host.subnets=[{id:'child',vnetId:'parent',name:body.name,cidr:body.cidr,networkId:'actual',networkName:'lab-guest-net',mode:body.mode,nic:body.nic,active:true,managed:true,ranges:[]}];if(action==='remove-subnet')host.subnets=[];return route.fulfill({json:{id:'child'}});}
  return route.fulfill({json:url.endsWith('/host/inventory')?host:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Subnets',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();
 await page.getByLabel('Parent VNet',{exact:true}).selectOption('parent');await page.getByLabel('Subnet name',{exact:true}).fill('web');await page.getByLabel('Subnet (CIDR)',{exact:true}).fill('10.40.1.0/24');await page.getByLabel('Subnet mode',{exact:true}).selectOption('nat');await page.getByLabel('Outbound NIC',{exact:true}).selectOption('eth0');await page.getByRole('button',{name:'Create subnet',exact:true}).click();
 const row=page.getByTestId('subnet');await expect(row).toContainText('Lab');await expect(row).toContainText('lab-guest-net');expect(posts[0]).toEqual({action:'subnet',body:{vnetId:'parent',name:'web',cidr:'10.40.1.0/24',mode:'nat',nic:'eth0'}});
 page.once('dialog',d=>d.dismiss());await row.getByRole('button',{name:'Remove subnet',exact:true}).click();expect(posts).toHaveLength(1);
 page.once('dialog',d=>d.accept());await row.getByRole('button',{name:'Remove subnet',exact:true}).click();await expect(row).toHaveCount(0);expect(posts[1]).toEqual({action:'remove-subnet',body:{id:'child'}});
});
test('direct VM creation requires available explicit accelerator without fallback',async({page})=>{
 const posts:any[]=[];const host={...inventory,capabilities:contracts.direct,direct:true,networkModes:['Offline'],accelerators:[{id:'whpx',available:false,reason:'Hypervisor unavailable'},{id:'tcg',available:true,reason:'Software emulation'}]};
 await page.route('**/api/**',route=>{const req=route.request(),url=req.url();if(req.method()==='POST'){posts.push(req.postDataJSON());return route.fulfill({json:{id:'created'}});}return route.fulfill({json:url.endsWith('/host/inventory')?host:url.endsWith('/session')?{token:'test'}:[]});});
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();
 await expect(page.getByRole('option',{name:'whpx · unavailable',exact:true})).toBeDisabled();await expect(page.getByText('whpx: Hypervisor unavailable',{exact:true})).toBeVisible();
 await page.getByLabel('VM name',{exact:true}).fill('lab');await page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button',{name:'Review + create',exact:true}).click();await expect(page.getByRole('button',{name:'Create without starting',exact:true})).toBeDisabled();
 await page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button',{name:'Basics',exact:true}).click();await page.getByLabel('Accelerator',{exact:true}).selectOption('tcg');
 await page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button',{name:'Installation',exact:true}).click();await page.getByLabel('Installer ISO',{exact:true}).fill('/example/linux.iso');await page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button',{name:'Networking',exact:true}).click();await page.getByLabel('Virtual network',{exact:true}).selectOption('Offline');
 await page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button',{name:'Review + create',exact:true}).click();await page.getByRole('button',{name:'Create without starting',exact:true}).click();await expect.poll(()=>posts.length).toBe(1);expect(posts[0].accelerator).toBe('tcg');
});

test('missing subnet networks block deletion unless removal was already recorded',async({page})=>{
 const posts:any[]=[];
 const subnet={vnetId:'parent',cidr:'10.40.1.0/24',networkId:'missing',networkName:'missing-network',mode:'internal',nic:'',active:false,managed:false,ranges:[]};
 const host={...inventory,subnets:[{...subnet,id:'unknown',name:'Unknown'},{...subnet,id:'pending',name:'Pending',deleting:true}]};
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();
  if(req.method()==='POST'){posts.push(req.postDataJSON());return route.fulfill({json:{ok:true}});}
  return route.fulfill({json:url.endsWith('/host/inventory')?host:url.endsWith('/session')?{token:'test'}:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Subnets',exact:true}).click();
 await page.getByRole('button',{name:'Unknown',exact:true}).click();const unknown=page.getByTestId('subnet');
 await expect(unknown).toContainText('Recovery required');
 await expect(unknown.getByRole('button',{name:'Remove subnet',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Close resource blade',exact:true}).click();await page.getByRole('button',{name:'Pending',exact:true}).click();const pending=page.getByTestId('subnet');
 await expect(pending).toContainText('Removal pending');
 page.once('dialog',d=>d.accept());await pending.getByRole('button',{name:'Resume removal',exact:true}).click();
 await expect.poll(()=>posts.length).toBe(1);expect(posts[0]).toEqual({id:'pending'});
});

test('backend operations govern controls independently of platform identity',async({page})=>{
 const capabilities={...contracts.libvirt,operations:{...contracts.libvirt.operations,vm:['list','shutdown'],host:['inventory'],temporaryVM:[],resource:[]}};
 const host={...inventory,capabilities};
 await page.route('**/api/**',route=>route.fulfill({json:route.request().url().endsWith('/host/inventory')?host:[]}));
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();
 await expect(page.getByRole('button',{name:'Create',exact:true})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Create temporary VM',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Virtual Networks',exact:true}).click();
 await expect(page.getByRole('button',{name:'Create VNet',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Create temporary network',exact:true})).toHaveCount(0);
 await expect(page.getByText('The host has not reported prepared Windows TAP bridge capabilities.',{exact:false})).toBeVisible();
 await expect(page.getByRole('button',{name:'Connect bridged network',exact:true})).toBeDisabled();
});

test('a prepared Windows bridge requires explicit TAP selection and creates an external network',async({page})=>{
 const adapter='12345678-1234-4321-8765-123456789abc',network='shared:22345678-1234-4321-8765-123456789abc';
 const host:any={...inventory,direct:true,capabilities:contracts.direct,vnets:[],subnets:[],networks:[],bridgePrerequisites:{available:true,reason:'Prepared bridge detected',adapters:[{id:adapter,name:'Dedicated TAP',available:true,reason:'Ready',bridge:'Network Bridge',uplinks:['Ethernet']}]}};
 const posts:any[]=[];
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){posts.push({action:url.split('/').pop(),body:req.postDataJSON()});host.networks=[{id:network,name:network,label:'External',mode:'Bridged LAN - external addressing',nic:'Dedicated TAP → Ethernet',active:false,state:'Ready on demand',managed:true,ranges:[]}];return route.fulfill({json:{accepted:true}});}
  return route.fulfill({json:url.endsWith('/host/inventory')?host:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Networks',exact:true}).click();
 await page.locator('summary').filter({hasText:'Prepared Windows TAP bridges'}).click();
 await page.getByLabel('Bridged network name',{exact:true}).fill('External');await page.getByLabel('Dedicated TAP adapter',{exact:true}).selectOption(adapter);
 await page.getByRole('button',{name:'Connect bridged network',exact:true}).click();
 await expect(page.getByTestId('managed-network')).toContainText('Dedicated TAP → Ethernet');
 expect(posts).toEqual([{action:'network',body:{name:'External',mode:'bridged',bridgeAdapterId:adapter}}]);
});

test('topology shows the running VM, actual NIC identity and selected uplink',async({page})=>{
 const network='shared:22345678-1234-4321-8765-123456789abc';
 const host={...inventory,capabilities:contracts.direct,direct:true,networkInterfaces:[{id:'nic-a',name:'lan0',mac:'52:54:00:01:02:03',model:'e1000e',network,attachments:[]}],machines:[{id:'vm-a',name:'Workstation',state:'running',managed:true,cpu:2,ram:2048,networks:[network],hardware:{nics:[{id:'nic-a',resourceId:'nic-a',mac:'52:54:00:01:02:03',model:'e1000e',network}]}}],networks:[{id:network,name:network,label:'Lab LAN',mode:'Bridged LAN',nic:'Dedicated TAP → Ethernet',ranges:[],active:true,managed:true}]};
 await page.route('**/api/**',route=>route.fulfill({json:route.request().url().endsWith('/host/inventory')?host:[]}));
 await page.goto('/');const topology=page.getByRole('heading',{name:'Network topology',exact:true}).locator('..');
 await expect(topology).toContainText('Workstation (running) · lan0 52:54:00:01:02:03');await expect(topology).toContainText('Connection: Dedicated TAP → Ethernet');
});

test('direct QEMU exposes local VNet and subnet setup with explicit isolation limits',async({page})=>{
 const host:any={...inventory,capabilities:contracts.direct,direct:true,vnets:[],subnets:[],networks:[]};const posts:any[]=[];
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST'){
   const action=url.split('/').pop(),body=req.postDataJSON();posts.push({action,body});
   if(action==='vnet')host.vnets=[{id:'parent',...body}];
   if(action==='subnet')host.subnets=[{id:'child',...body,networkId:'shared:child',networkName:'Lab / Guests',active:false,state:'Ready on demand',managed:true,ranges:[]}];
   return route.fulfill({json:{id:action==='vnet'?'parent':'child'}});
  }
  return route.fulfill({json:url.endsWith('/host/inventory')?host:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Networks',exact:true}).click();
 await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByLabel('VNet name',{exact:true}).fill('Lab');await page.getByLabel('VNet address space (CIDR)',{exact:true}).fill('10.40.0.0/16');await page.getByRole('button',{name:'Create VNet',exact:true}).click();await expect(page.getByTestId('vnet')).toContainText('Lab');
 await page.getByRole('button',{name:'Subnets',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByLabel('Parent VNet',{exact:true}).selectOption('parent');await page.getByLabel('Subnet name',{exact:true}).fill('Guests');await page.getByLabel('Subnet (CIDR)',{exact:true}).fill('10.40.1.0/24');
 await expect(page.getByRole('option',{name:'Internet · shared NAT / DHCP',exact:true})).toBeEnabled();await page.getByRole('combobox',{name:'Subnet mode',exact:true}).selectOption('nat');await page.getByRole('button',{name:'Create subnet',exact:true}).click();
 await expect(page.getByTestId('subnet')).toContainText('Ready on demand');expect(posts[1].body.vnetId).toBe('parent');expect(posts[1].body.mode).toBe('nat');
});
