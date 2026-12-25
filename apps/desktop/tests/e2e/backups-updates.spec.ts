import {test,expect,type Page} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',restoredId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const vm={id,name:'Original',managed:true,state:'shut off',cpu:2,ram:2048,size:16,network:'Offline',networks:[],media:false};
const summary=(identity=id,name='Original')=>({format:'virtufold-vm-backup',version:1,id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',backend:'direct-qemu',vmId:identity,name,createdAt:'2026-12-25T12:00:00Z',files:[{path:'disk.qcow2',bytes:100,sha256:'a'.repeat(64)}]});
async function openVMs(page:Page){await page.goto('/');await page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Virtual Machines',exact:true}).click();}

test('offline backup holds navigation and guest actions until the verified copy completes',async({page})=>{
 let release!:()=>void,posts=0;const gate=new Promise<void>(resolve=>release=resolve);
 await page.route('**/api/**',async route=>{
  const req=route.request(),url=new URL(req.url()).pathname;
  if(url==='/api/session')return route.fulfill({json:{token:'owner'}});
  if(url.endsWith('/backup-create')){expect(req.headers()['x-virtufold-token']).toBe('owner');expect(req.postDataJSON()).toEqual({destination:'/backups/original'});posts++;await gate;return route.fulfill({json:{...summary(),bundle:'/backups/original'}});}
  return route.fulfill({json:url==='/api/persistent-vms'?[vm]:{capabilities:contracts.direct,machines:[vm],networks:[],disks:[],volumes:[],nics:[]}});
 });
 await openVMs(page);await page.getByRole('button',{name:'Original',exact:true}).click();await page.getByRole('button',{name:'Backups',exact:true}).click();
 await page.getByLabel('New backup folder').fill('/backups/original');await page.getByRole('button',{name:'Create verified backup',exact:true}).click();
 await expect(page.getByText('Checking and copying VM data.',{exact:false})).toBeVisible();await expect(page.getByRole('button',{name:'Start VM',exact:true})).toBeDisabled();
 await expect(page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Settings',exact:true})).toBeDisabled();await expect(page.getByRole('heading',{name:'Backups',exact:true})).toBeVisible();
 release();await expect(page.getByText('Backup created and verified.',{exact:false})).toBeVisible();expect(posts).toBe(1);
 await expect(page.getByLabel('Existing backup folder')).toHaveValue('/backups/original');
});

test('restore verifies integrity, refuses existing identities and requires confirmation',async({page})=>{
 let restored=false,verify=0,posts=0;
 await page.route('**/api/**',route=>{
  const req=route.request(),url=new URL(req.url()).pathname;
  if(url==='/api/session')return route.fulfill({json:{token:'owner'}});
  if(url==='/api/backups/verify'){expect(req.headers()['x-virtufold-token']).toBe('owner');verify++;if(verify===1)return route.fulfill({status:400,json:{error:'VM backup integrity check failed: disk.qcow2'}});return route.fulfill({json:verify===2?summary():summary(restoredId,'Recovered')});}
  if(url==='/api/backups/restore'){posts++;restored=true;return route.fulfill({json:{id:restoredId,restored:true}});}
  return route.fulfill({json:url==='/api/persistent-vms'?[vm,...(restored?[{...vm,id:restoredId,name:'Recovered'}]:[])]:{capabilities:contracts.direct,machines:[vm],networks:[],disks:[],volumes:[],nics:[]}});
 });
 await openVMs(page);await page.getByRole('button',{name:'Restore backup',exact:true}).click();await page.getByLabel('Existing backup folder').fill('/backups/corrupt');await page.getByRole('button',{name:'Verify backup',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('integrity check failed');await expect(page.getByRole('button',{name:'Restore stopped VM',exact:true})).toHaveCount(0);
 await page.getByLabel('Existing backup folder').fill('/backups/existing');await page.getByRole('button',{name:'Verify backup',exact:true}).click();await expect(page.getByRole('button',{name:'Restore stopped VM',exact:true})).toBeDisabled();
 await page.getByLabel('Existing backup folder').fill('/backups/lost-vm');await page.getByRole('button',{name:'Verify backup',exact:true}).click();await expect(page.getByRole('button',{name:'Restore stopped VM',exact:true})).toBeEnabled();
 page.once('dialog',dialog=>dialog.dismiss());await page.getByRole('button',{name:'Restore stopped VM',exact:true}).click();expect(posts).toBe(0);
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Restore stopped VM',exact:true}).click();await expect(page.getByRole('heading',{name:'Recovered',exact:true})).toBeVisible();expect(posts).toBe(1);
});

test('running guests cannot create an offline backup',async({page})=>{
 const running={...vm,state:'running'};
 await page.route('**/api/**',route=>route.fulfill({json:new URL(route.request().url()).pathname==='/api/persistent-vms'?[running]:{capabilities:contracts.direct,machines:[running],networks:[],disks:[],volumes:[],nics:[]}}));
 await openVMs(page);await page.getByRole('button',{name:'Original',exact:true}).click();await page.getByRole('button',{name:'Backups',exact:true}).click();await page.getByLabel('New backup folder').fill('/backups/running');await expect(page.getByRole('button',{name:'Create verified backup',exact:true})).toBeDisabled();
});

test('settings shows retained rollback availability without applying an update from a running manager',async({page})=>{
 await page.route('**/api/**',route=>route.fulfill({json:new URL(route.request().url()).pathname==='/api/application/updates'?{supported:true,version:'0.3.9-beta.1',pending:false,rollbackAvailable:true}:{capabilities:contracts.direct,machines:[],networks:[],disks:[],volumes:[],nics:[]}}));
 await page.goto('/');await page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Settings',exact:true}).click();await expect(page.getByText('0.3.9-beta.1',{exact:true})).toBeVisible();await expect(page.getByText('A previous application version is retained',{exact:false})).toBeVisible();await expect(page.getByText('Updates and rollback require stopped guests',{exact:false})).toBeVisible();
 await page.setViewportSize({width:320,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
