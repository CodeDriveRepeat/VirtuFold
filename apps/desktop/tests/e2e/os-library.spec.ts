import {test,expect} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const host={direct:true,capabilities:contracts.direct,machines:[],networks:[],nics:[],volumes:[],disks:[],isoExample:'C:\\Users\\Example\\Downloads\\installer.iso'};
test('OS discovery is explicit and a verified download feeds the installer form',async({page})=>{
 let discovered=false,started=false,ready=false;
 await page.route('**/api/**',route=>{
  const req=route.request(),url=req.url();
  if(url.endsWith('/session'))return route.fulfill({json:{token:'fixture'}});
  if(url.endsWith('/host/inventory'))return route.fulfill({json:host});
  if(url.endsWith('/os-library/catalog')){discovered=true;return route.fulfill({json:{releases:[{id:'ubuntu',name:'Ubuntu Desktop',version:'26.10',arch:'x86_64'}]}});}
  if(url.endsWith('/os-library/download')){expect(req.postDataJSON()).toEqual({id:'ubuntu'});expect(req.headers()['x-virtufold-token']).toBe('fixture');started=true;return route.fulfill({json:{id:'download'}});}
  if(url.endsWith('/os-library'))return route.fulfill({json:{directory:'C:\\Users\\Example\\Downloads\\VirtuFold\\ISOs',downloads:started?[{id:'download',name:'Ubuntu Desktop',version:'26.10',filename:'ubuntu.iso',status:ready?'ready':'downloading',bytes:42,total:42,...(ready?{file:'C:\\Users\\Example\\Downloads\\VirtuFold\\ISOs\\ubuntu.iso'}:{})}]:[]}});
  return route.fulfill({json:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Images',exact:true}).click();expect(discovered).toBe(false);expect(started).toBe(false);
 await page.getByRole('button',{name:'Find latest releases',exact:true}).click();
 await page.getByRole('button',{name:'Download Ubuntu Desktop',exact:true}).click();
 await expect(page.getByRole('button',{name:'Cancel Ubuntu Desktop download',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Use Ubuntu Desktop ISO',exact:true})).toHaveCount(0);
 ready=true;await page.getByRole('button',{name:'Use Ubuntu Desktop ISO',exact:true}).click();
 await page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button',{name:'Installation',exact:true}).click();
 await expect(page.getByLabel('Installer ISO',{exact:true})).toHaveValue('C:\\Users\\Example\\Downloads\\VirtuFold\\ISOs\\ubuntu.iso');
});

test('failed release sources remain actionable and do not offer a fake download',async({page})=>{
 await page.route('**/api/**',route=>{
  const url=route.request().url();if(url.endsWith('/host/inventory'))return route.fulfill({json:host});
  if(url.endsWith('/os-library/catalog'))return route.fulfill({json:{releases:[{id:'mint',name:'Linux Mint Cinnamon',error:'Release server returned HTTP 503'}]}});
  return route.fulfill({json:url.endsWith('/os-library')?{directory:'Downloads',downloads:[]}:[]});
 });
 await page.goto('/');await page.getByRole('button',{name:'Images',exact:true}).click();await page.getByRole('button',{name:'Find latest releases',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('HTTP 503');await expect(page.getByRole('button',{name:'Download Linux Mint Cinnamon',exact:true})).toHaveCount(0);
});
