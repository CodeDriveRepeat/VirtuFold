import {test,expect} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const inventory={capabilities:contracts.libvirt,machines:[],networks:[],volumes:[],disks:[],nics:['eth0'],vnets:[{id:'parent',name:'Lab',cidr:'10.40.0.0/16'}],subnets:[] as object[]};
test('subnet creation sends explicit parent and confirms only owned removal',async({page})=>{
 const host=structuredClone(inventory),posts:{action:string;body:any}[]=[];
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();if(url.endsWith('/session'))return route.fulfill({json:{token:'test'}});
  if(req.method()==='POST') {const action=url.split('/').pop()!,body=req.postDataJSON();posts.push({action,body});if(action==='subnet')host.subnets=[{id:'child',vnetId:'parent',name:body.name,cidr:body.cidr,networkId:'actual',networkName:'lab-guest-net',mode:body.mode,nic:body.nic,active:true,managed:true,ranges:[]}];if(action==='remove-subnet')host.subnets=[];return route.fulfill({json:{ok:true}});}
  return route.fulfill({json:url.endsWith('/host/inventory')?host:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Subnets',exact:true}).click();
 await page.getByLabel('Parent VNet',{exact:true}).selectOption('parent');await page.getByLabel('Subnet name',{exact:true}).fill('web');await page.getByLabel('Subnet (CIDR)',{exact:true}).fill('10.40.1.0/24');await page.getByLabel('Subnet mode',{exact:true}).selectOption('nat');await page.getByLabel('Outbound NIC',{exact:true}).selectOption('eth0');await page.getByRole('button',{name:'Create subnet',exact:true}).click();
 const row=page.getByTestId('subnet');await expect(row).toContainText('Lab');await expect(row).toContainText('lab-guest-net');expect(posts[0]).toEqual({action:'subnet',body:{vnetId:'parent',name:'web',cidr:'10.40.1.0/24',mode:'nat',nic:'eth0'}});
 page.once('dialog',d=>d.dismiss());await row.getByRole('button',{name:'Remove subnet',exact:true}).click();expect(posts).toHaveLength(1);
 page.once('dialog',d=>d.accept());await row.getByRole('button',{name:'Remove subnet',exact:true}).click();await expect(row).toHaveCount(0);expect(posts[1]).toEqual({action:'remove-subnet',body:{id:'child'}});
});
test('direct VM creation requires available explicit accelerator without fallback',async({page})=>{
 const posts:any[]=[];const host={...inventory,capabilities:contracts.direct,direct:true,networkModes:['Offline'],accelerators:[{id:'whpx',available:false,reason:'Hypervisor unavailable'},{id:'tcg',available:true,reason:'Software emulation'}]};
 await page.route('**/api/**',route=>{const req=route.request(),url=req.url();if(req.method()==='POST'){posts.push(req.postDataJSON());return route.fulfill({json:{ok:true}});}return route.fulfill({json:url.endsWith('/host/inventory')?host:url.endsWith('/session')?{token:'test'}:[]});});
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();const create=page.getByRole('button',{name:'Create persistent VM',exact:true});await expect(create).toBeDisabled();await expect(page.getByRole('option',{name:'whpx · unavailable',exact:true})).toBeDisabled();await expect(page.getByText('whpx: Hypervisor unavailable',{exact:true})).toBeVisible();
 await page.getByLabel('VM name',{exact:true}).fill('lab');await page.getByLabel('Installer ISO',{exact:true}).fill('/example/linux.iso');await page.locator('.persistent select[name=network]').selectOption('Offline');await page.getByLabel('Accelerator',{exact:true}).selectOption('tcg');await expect(create).toBeEnabled();await create.click();await expect.poll(()=>posts.length).toBe(1);expect(posts[0].accelerator).toBe('tcg');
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
 const unknown=page.getByTestId('subnet').filter({hasText:'Unknown'});
 await expect(unknown).toContainText('Recovery required');
 await expect(unknown.getByRole('button',{name:'Remove subnet',exact:true})).toBeDisabled();
 const pending=page.getByTestId('subnet').filter({hasText:'Pending'});
 await expect(pending).toContainText('Removal pending');
 page.once('dialog',d=>d.accept());await pending.getByRole('button',{name:'Resume removal',exact:true}).click();
 await expect.poll(()=>posts.length).toBe(1);expect(posts[0]).toEqual({id:'pending'});
});

test('backend operations govern controls independently of platform identity',async({page})=>{
 const capabilities={...contracts.libvirt,operations:{...contracts.libvirt.operations,vm:['list','shutdown'],host:['inventory'],temporaryVM:[],resource:[]}};
 const host={...inventory,capabilities};
 await page.route('**/api/**',route=>route.fulfill({json:route.request().url().endsWith('/host/inventory')?host:[]}));
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();
 await expect(page.getByRole('button',{name:'Create persistent VM',exact:true})).toBeDisabled();
 await expect(page.getByRole('option',{name:'Windows 11 · firmware and TPM not qualified'})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Create temporary VM',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Virtual Networks',exact:true}).click();
 await expect(page.getByRole('button',{name:'Create VNet',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Create temporary network',exact:true})).toHaveCount(0);
 await expect(page.getByText('Shared networks and independent subnets are unavailable on this backend. Choose connectivity explicitly when creating a VM.')).toBeVisible();
});
