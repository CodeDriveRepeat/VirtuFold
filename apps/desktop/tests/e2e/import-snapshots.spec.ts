import {test,expect} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',snapshotId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
for(const backend of ['direct','libvirt'] as const)test(`${backend}: import and snapshot controls, validation and restore confirmation (mocked API)`,async({page})=>{
 const actions:{action:string;body:Record<string,unknown>}[]=[],snapshots:{id:string;name:string;createdAt:string}[]=[];
 const machine={id,name:'Imported',cpu:2,ram:2048,state:'shut off',media:false,disk:'/test/disk',managed:true};
 await page.route('**/api/**',async route=>{
  const req=route.request(),action=req.url().split('/').pop()!;
  if(action==='session')return route.fulfill({json:{token:'test'}});
  if(action==='inventory')return route.fulfill({json:{capabilities:contracts[backend],direct:backend==='direct',accelerators:[{id:'tcg',available:true}],machines:[],networks:[{id:'network',name:'Offline',active:true,ranges:[]}],volumes:[],disks:[],nics:[]}});
  if(action==='snapshots')return route.fulfill({json:snapshots});
  if(req.method()==='POST'){
   const body=req.postDataJSON();actions.push({action,body});
   if(action==='snapshot-create')snapshots.push({id:snapshotId,name:String(body.name),createdAt:new Date().toISOString()});
   if(action==='snapshot-delete')snapshots.splice(0);
   return route.fulfill({json:action==='import'?{id}:{accepted:true}});
  }
  return route.fulfill({json:[machine]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Import',exact:true}).click();
 await page.getByLabel('Source file on host').fill('/source/disk.vhdx');await page.getByLabel('Imported VM name').fill('Imported');
 await page.getByRole('button',{name:'Next',exact:true}).click();
 if(backend==='direct')await page.getByLabel('Import accelerator',{exact:true}).selectOption('tcg');else await page.getByLabel('Import virtual network',{exact:true}).selectOption('network');
 await page.getByRole('button',{name:'Next',exact:true}).click();
 await page.getByRole('button',{name:'Import a copy'}).click();expect(actions).toHaveLength(0);
 await page.getByLabel('I have fully shut down').check();await page.getByRole('button',{name:'Import a copy'}).click();
 await expect(page.getByTestId('persistent-vm')).toBeVisible();expect(actions[0].body.sourceStopped).toBe(true);
 await page.getByRole('button',{name:'Snapshots',exact:true}).click();await page.getByLabel('Snapshot name',{exact:true}).fill('Before update');await page.getByRole('button',{name:'Create snapshot',exact:true}).click();
 await expect(page.getByRole('button',{name:'Restore Before update'})).toBeVisible();
 page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'Restore Before update'}).click();expect(actions.some(a=>a.action==='snapshot-restore')).toBe(false);
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Restore Before update'}).click();await expect.poll(()=>actions.some(a=>a.action==='snapshot-restore'&&a.body.snapshotId===snapshotId)).toBe(true);
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete Before update'}).click();await expect(page.getByText('No snapshots.',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Refresh snapshots',exact:true})).toBeFocused();
});
