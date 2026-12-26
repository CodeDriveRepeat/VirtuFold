import {test,expect,type Page} from '@playwright/test';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',networkId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const machine={id,name:'Baseline',managed:true,state:'shut off',guestProfile:'linux-bios',size:8,cpu:2,ram:2048,media:false,disk:'/fixture/disk.qcow2',networks:[],hardware:{controller:'virtio',display:'virtio-vga',videoMemory:16,tpm:'none',nics:[{id:'main',model:'virtio-net-pci',network:'Offline'}],disks:[],externalDisks:[],boot:['disk','cdrom']},ownedDisks:[]};
async function fixture(page:Page){
 const posts:{url:string;body:any}[]=[];
 await page.route('**/api/**',route=>{const request=route.request(),url=new URL(request.url()).pathname;
  if(url==='/api/session')return route.fulfill({json:{token:'fixture'}});
  if(url==='/api/host/diagnostics')return route.fulfill({json:{checkedAt:new Date().toISOString(),checks:[{id:'acceleration',label:'Hardware acceleration',status:'attention',detail:'Software emulation selected.',nextStep:'Check the supported accelerator.'}],networks:{checks:[{id:'address',label:'Guest addressing',status:'unverified',detail:'Guest address unverified.',nextStep:'Inspect the guest address.'}]}}});
  if(url==='/api/host/inventory')return route.fulfill({json:{capabilities:contracts.direct,direct:true,machines:[machine],networks:[{id:'shared:'+networkId,name:'Lab',label:'Lab',managed:true,active:true,mode:'Shared isolated Ethernet - static guest addresses',ranges:[{cidr:'192.168.80.0/24',gateway:'None (isolated)',dhcp:'None'}]}],networkModes:['Offline','shared:'+networkId],accelerators:[{id:'tcg',available:true}],disks:[],volumes:[],nics:[]}});
  if(url==='/api/persistent-vms'&&request.method()==='GET')return route.fulfill({json:[machine]});
  if(url==='/api/backup-schedules'&&request.method()==='GET')return route.fulfill({json:{schedules:[]}});
  if(request.method()==='POST'){posts.push({url,body:request.postDataJSON()});return route.fulfill({json:url.endsWith('/export-disk')?{verified:true}:url.endsWith('/cloud-ready')?{ready:true}:url.endsWith('/resize')?{accepted:true,size:request.postDataJSON().size}:{accepted:true,id}});}
  return route.fulfill({json:[]});
 });await page.goto('/');return posts;
}
async function openVm(page:Page){await page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Baseline',exact:true}).click();}
test('readiness diagnostics distinguish prerequisites from unverified networking',async({page})=>{
 await fixture(page);await page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Settings',exact:true}).click();await expect(page.getByRole('heading',{name:'Host and VM readiness',exact:true})).toBeVisible();await expect(page.getByText('Hardware acceleration · Needs attention',{exact:true})).toBeVisible();await expect(page.getByText('Guest addressing · Not verified',{exact:true})).toBeVisible();
});
test('clone requires generalization and growth sends reviewed capacity',async({page})=>{
 const posts=await fixture(page);await openVm(page);await page.getByRole('button',{name:'Clone VM',exact:true}).click();await page.getByLabel('Clone name',{exact:true}).fill('Copy');await page.getByRole('button',{name:'Create offline clone',exact:true}).click();expect(posts).toHaveLength(0);await page.getByLabel('I have generalized',{exact:false}).check();await page.getByRole('button',{name:'Create offline clone',exact:true}).click();await expect.poll(()=>posts.length).toBe(1);expect(posts[0].body).toEqual({name:'Copy',generalized:true});
 await page.getByRole('button',{name:'Grow system disk',exact:true}).click();await page.getByLabel('New system disk size (GiB)',{exact:true}).fill('16');await page.getByRole('button',{name:'Grow disk',exact:true}).click();await expect.poll(()=>posts.length).toBe(2);expect(posts[1].body).toEqual({size:16});
});
test('schedules and disk exports send owner requests',async({page})=>{
 const posts=await fixture(page);await openVm(page);await page.getByRole('navigation',{name:'Baseline sections'}).getByRole('button',{name:'Backups',exact:true}).click();await expect(page.getByRole('heading',{name:'Scheduled offline backups',exact:true})).toBeVisible();await page.getByLabel('Interval (hours)',{exact:true}).fill('12');await page.getByLabel('Recovery points to retain',{exact:true}).fill('4');await page.getByRole('button',{name:'Save schedule',exact:true}).click();await expect.poll(()=>posts.length).toBe(1);expect(posts[0].body).toEqual({vmId:id,intervalHours:12,retain:4});
 await page.getByRole('navigation',{name:'Baseline sections'}).getByRole('button',{name:'Disks',exact:true}).click();await page.getByLabel('New absolute destination path',{exact:true}).fill('/exports/baseline.qcow2');await page.getByRole('button',{name:'Export disk',exact:true}).click();await expect(page.getByText('Disk exported and verified.',{exact:true})).toBeVisible();expect(posts[1].body).toEqual({destination:'/exports/baseline.qcow2',format:'qcow2'});
});
for(const width of [320,1440])test(`new VM operations fit at ${width}px`,async({page},testInfo)=>{
 await page.setViewportSize({width,height:900});await fixture(page);await openVm(page);await page.getByRole('button',{name:'Grow system disk',exact:true}).click();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 await page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Automated Ubuntu VM',exact:true}).click();await expect(page.getByRole('combobox',{name:'Owned subnet',exact:true}).locator('option')).toHaveCount(2);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);await page.screenshot({path:testInfo.outputPath('automated-setup.png'),fullPage:true});
});
test('automated provisioning reviews the definition and retains identity across readiness retry',async({page})=>{
 await fixture(page);await page.route('**/api/ubuntu-lts',route=>route.fulfill({json:{url:'https://cloud-images.ubuntu.com/minimal/releases/noble/release-20261211/ubuntu-24.04-minimal-cloudimg-amd64.img',sha256:'a'.repeat(64)}}));let creates=0,starts=0,checks=0,running=false;
 await page.route('**/api/persistent-vms/cloud',route=>{creates++;return route.fulfill({json:{id}});});
 await page.route('**/api/persistent-vms',route=>route.fulfill({json:[{...machine,state:running?'running':'shut off'}]}));
 await page.route('**/api/persistent-vms/*/start',route=>{starts++;running=true;return route.fulfill({json:{accepted:true}});});
 await page.route('**/api/persistent-vms/*/cloud-ready',route=>{checks++;return checks===1?route.fulfill({status:503,json:{error:'Guest setup is still pending'}}):route.fulfill({json:{ready:true}});});
 await page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name:'Virtual Machines',exact:true}).click();await page.getByRole('button',{name:'Automated Ubuntu VM',exact:true}).click();
 await page.getByRole('button',{name:'Find Ubuntu LTS image',exact:true}).click();
 for(const [name,value]of [['VM name','Automated'],['Guest hostname','automated'],['Guest username','labuser'],['SSH public key','ssh-ed25519 AAAAFixture test'],['Static guest IPv4 address','192.168.80.10']])await page.getByRole('textbox',{name,exact:true}).fill(value);
 await page.getByRole('combobox',{name:'Owned subnet',exact:true}).selectOption('shared:'+networkId);await page.getByRole('button',{name:'Review VM definition',exact:true}).click();await expect(page.getByRole('heading',{name:'Review and provision',exact:true})).toBeFocused();expect(creates).toBe(0);
 await page.getByRole('button',{name:'Create and verify Ubuntu',exact:true}).click();await expect(page.getByRole('alert')).toContainText('The created VM is retained');expect(creates).toBe(1);expect(starts).toBe(1);
 await page.getByRole('button',{name:'Retry start and readiness',exact:true}).click();await expect(page.getByTestId('persistent-vm')).toBeVisible();expect(creates).toBe(1);expect(starts).toBe(1);expect(checks).toBe(2);
});
