import {test,expect} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
test('independent NICs are created, attached, detached, edited and retained as resources',async({page})=>{
 const actions:{action:string;body:Record<string,unknown>}[]=[];
 let nic:{id:string;name:string;model:string;network:string;mac:string;attachments:{id:string;name:string;state:string}[]} | undefined;
 const vm={id:'vm-a',name:'Workstation',state:'shut off',managed:true,cpu:2,ram:2048,networks:[]};
 const network={id:'Internet (NAT)',name:'Internet (NAT)',active:true,managed:false,mode:'NAT',nic:'',ranges:[]};
 await page.route('**/api/**',route=>{
  const request=route.request(),url=request.url();if(url.endsWith('/session'))return route.fulfill({json:{token:'fixture'}});
  if(request.method()==='POST'){
   const action=url.split('/').pop()!,body=request.postDataJSON();actions.push({action,body});
   if(action==='nic')nic={id:'nic-a',...body,mac:'52:54:00:01:02:03',attachments:[]};
   if(action==='attach-nic')nic!.attachments=[{id:vm.id,name:vm.name,state:vm.state}];
   if(action==='detach-nic')nic!.attachments=[];
   if(action==='update-nic')Object.assign(nic!,body);
   if(action==='remove-nic')nic=undefined;
   return route.fulfill({json:{accepted:true}});
  }
  return route.fulfill({json:{capabilities:contracts.direct,direct:true,machines:[vm],networks:[network],networkInterfaces:nic?[nic]:[],volumes:[],disks:[],nics:[]}});
 });
 await page.goto('/');await page.getByRole('button',{name:'Network interfaces',exact:true}).click();
 await page.getByLabel('NIC name',{exact:true}).fill('lan0');await page.getByLabel('NIC network',{exact:true}).selectOption('Internet (NAT)');await page.getByRole('button',{name:'Create network interface',exact:true}).click();
 const row=page.getByTestId('nic-resource');await expect(row.getByRole('heading',{name:'lan0'})).toBeVisible();
 await row.getByLabel('Stopped VM',{exact:true}).selectOption('vm-a');await row.getByRole('button',{name:'Attach NIC',exact:true}).click();await expect(row.getByText('Attached to Workstation (shut off)',{exact:true})).toBeVisible();
 await expect(row.getByText('Edit detached NIC',{exact:true})).toHaveCount(0);
 await row.getByRole('button',{name:'Detach from Workstation',exact:true}).click();await expect(row.getByText('Detached',{exact:true})).toBeVisible();
 await row.getByText('Edit detached NIC',{exact:true}).click();await row.getByLabel('NIC name',{exact:true}).fill('retained');await row.getByRole('button',{name:'Save network interface',exact:true}).click();await expect(row.getByRole('heading',{name:'retained'})).toBeVisible();
 page.once('dialog',dialog=>dialog.accept());await row.getByRole('button',{name:'Delete NIC',exact:true}).click();await expect(row).toHaveCount(0);
 expect(actions.map(row=>row.action)).toEqual(['nic','attach-nic','detach-nic','update-nic','remove-nic']);expect(actions[1].body).toEqual({id:'vm-a',nicId:'nic-a'});
});
test('unknown VM ownership blocks independent NIC mutations',async({page})=>{
 const resource={id:'nic-a',name:'UnknownAttachment',model:'e1000e',network:'Offline',mac:'52:54:00:01:02:03',attachments:[]};
 await page.route('**/api/**',route=>route.fulfill({json:{capabilities:contracts.direct,direct:true,machines:[{id:'unresolved',name:'Unresolved',state:'unknown',networks:[]}],networks:[],networkInterfaces:[resource],volumes:[],disks:[],nics:[]}}));
 await page.goto('/');await page.getByRole('button',{name:'Network interfaces',exact:true}).click();await expect(page.getByRole('alert')).toContainText('ownership is unresolved');
 const row=page.getByTestId('nic-resource');await expect(row.getByRole('button',{name:'Attach NIC',exact:true})).toBeDisabled();await expect(row.getByRole('button',{name:'Delete NIC',exact:true})).toBeDisabled();
});
