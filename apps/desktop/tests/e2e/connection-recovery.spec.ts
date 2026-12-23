import {test,expect} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};

const host={capabilities:contracts.direct,direct:true,machines:[],networks:[],vnets:[],subnets:[],networkInterfaces:[],disks:[],volumes:[],nics:[]};
test('expired launch sessions explain reopening while resource permission errors retain their details',async({page})=>{
 let expired=false,posts=0;
 await page.route('**/api/**',route=>{
  const url=new URL(route.request().url()).pathname;
  if(url==='/api/session')return route.fulfill(expired?{status:403,json:{error:'Open VirtuFold with a valid launch or viewing link.'}}:{json:{token:'fixture'}});
  if(route.request().method()==='POST'){posts++;return route.fulfill({status:403,json:{error:'ISO access denied by host permissions'}});}
  return route.fulfill({json:host});
 });
 await page.goto('/#'+'1'.repeat(64));
 const denied=await page.evaluate(async()=>{const {apiFetch}=await import('/src/local.ts');const response=await apiFetch('/api/iso-chooser/remember',{method:'POST',body:'{}'});return {status:response.status,body:await response.json()};});
 expect(denied).toEqual({status:403,body:{error:'ISO access denied by host permissions'}});expect(posts).toBe(1);
 expired=true;
 const message=await page.evaluate(async()=>{const {apiFetch}=await import('/src/local.ts');try{await apiFetch('/api/session');return '';}catch(error){return String(error);}});
 expect(message).toContain('Reopen VirtuFold from its application shortcut');
});
test('Create and start installation recovers dropped create and start replies without changing request identities',async({page})=>{
 const id='11223344-1234-4234-8234-123456789abc',attempts={create:[] as string[],start:[] as string[]};let vm:Record<string,unknown>|undefined;
 await page.route('**/api/**',route=>{
  const req=route.request(),url=new URL(req.url()).pathname;
  if(url==='/api/session')return route.fulfill({headers:{'X-VirtuFold-Replay':'native-resources-v1'},json:{token:'fixture'}});
  if(req.method()==='POST'){
   if(url==='/api/persistent-vms'){
    attempts.create.push(req.headers()['x-virtufold-request']);
    vm={...req.postDataJSON(),id,state:'shut off',media:true,managed:true};
    if(attempts.create.length===1)return route.abort('connectionreset');
    return route.fulfill({json:{id}});
   }
   if(url.endsWith('/start')){
    attempts.start.push(req.headers()['x-virtufold-request']);vm!.state='running';
    if(attempts.start.length===1)return route.abort('connectionreset');
   }
   return route.fulfill({json:{accepted:true}});
  }
  return route.fulfill({json:url==='/api/host/inventory'?{...host,accelerators:[{id:'tcg',available:true,reason:'Explicit software emulation'}],networkModes:['Offline'],networks:[{id:'Offline',name:'Offline',ranges:[],mode:'Offline'}]}:vm?[vm]:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();
 await page.getByLabel('VM name',{exact:true}).fill('RecoveryVM');await page.getByLabel('Accelerator',{exact:true}).selectOption('tcg');
 const steps=page.getByRole('navigation',{name:'Create VM steps'});
 await steps.getByRole('button',{name:'Networking',exact:true}).click();await page.getByLabel('Virtual network',{exact:true}).selectOption('Offline');
 await steps.getByRole('button',{name:'Installation',exact:true}).click();await page.getByLabel('Installer ISO',{exact:true}).fill('C:/Example/installer.iso');
 await steps.getByRole('button',{name:'Review + create',exact:true}).click();await page.getByRole('button',{name:'Create and start installation',exact:true}).click();
 await expect(page.getByRole('button',{name:'Shut down',exact:true})).toBeEnabled();await expect(page.getByRole('heading',{name:'RecoveryVM',exact:true})).toBeVisible();
 for(const values of Object.values(attempts)){expect(values).toHaveLength(2);expect(values[0]).toMatch(/^[a-f0-9-]{36}$/);expect(values[1]).toBe(values[0]);}
 expect(attempts.create[0]).not.toBe(attempts.start[0]);await expect(page.getByRole('alert')).toHaveCount(0);
});
for(const resource of ['vnet','subnet','nic'])test(`${resource} recovers a dropped reply with the same request identity`,async({page})=>{
 let attempts=0;const identities:string[]=[];
 await page.route('**/api/**',route=>{
  const req=route.request(),url=new URL(req.url()).pathname;
  if(url==='/api/session')return route.fulfill({headers:{'X-VirtuFold-Replay':'native-resources-v1'},json:{token:'fixture'}});
  if(url===`/api/host/${resource}`&&req.method()==='POST'){
   attempts++;identities.push(req.headers()['x-virtufold-request']);
   if(attempts===1)return route.abort('connectionreset');
   return route.fulfill({json:{id:'created'}});
  }
  return route.fulfill({json:url==='/api/host/inventory'?{...host,vnets:[{id:'parent',name:'Lab',cidr:'10.40.0.0/16'}],networks:[{id:'Offline',name:'Offline',mode:'Offline',ranges:[]}]}:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:resource==='vnet'?'Virtual Networks':resource==='subnet'?'Subnets':'Network interfaces',exact:true}).click();
 if(resource==='nic'){await page.getByLabel('NIC name',{exact:true}).fill('lan');await page.getByLabel('NIC network',{exact:true}).selectOption('Offline');}
 else{await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByLabel(resource==='vnet'?'VNet name':'Subnet name',{exact:true}).fill('LabNetwork');await page.getByLabel(resource==='vnet'?'VNet address space (CIDR)':'Subnet (CIDR)',{exact:true}).fill(resource==='vnet'?'10.40.0.0/16':'10.40.1.0/24');if(resource==='subnet')await page.getByLabel('Parent VNet',{exact:true}).selectOption('parent');}
 await page.getByRole('button',{name:resource==='vnet'?'Create VNet':resource==='subnet'?'Create subnet':'Create network interface',exact:true}).click();
 await expect.poll(()=>attempts).toBe(2);expect(identities[0]).toMatch(/^[a-f0-9-]{36}$/);expect(identities[1]).toBe(identities[0]);await expect(page.getByText(/Cannot reach VirtuFold/)).toHaveCount(0);
});

for(const support of [true,false])test(`persistent transport failure retains VNet form and ${support?'retries once':'does not replay an old server mutation'}`,async({page})=>{
 let attempts=0;
 await page.route('**/api/**',route=>{
  const req=route.request(),url=new URL(req.url()).pathname;
  if(url==='/api/session')return route.fulfill({headers:support?{'X-VirtuFold-Replay':'native-resources-v1'}:{},json:{token:'fixture'}});
  if(req.method()==='POST'){attempts++;return route.abort('connectionreset');}
  return route.fulfill({json:url==='/api/host/inventory'?host:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Networks',exact:true}).click();await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByLabel('VNet name',{exact:true}).fill('Retained');await page.getByLabel('VNet address space (CIDR)',{exact:true}).fill('10.40.0.0/16');await page.getByRole('button',{name:'Create VNet',exact:true}).click();
 await expect(page.getByText(/Cannot reach VirtuFold/)).toBeVisible();await expect(page.getByLabel('VNet name',{exact:true})).toHaveValue('Retained');expect(attempts).toBe(support?2:1);await expect(page.getByText(/may already have completed/)).toBeVisible();
});
