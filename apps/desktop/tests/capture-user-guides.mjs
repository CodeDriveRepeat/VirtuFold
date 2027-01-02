// Opt-in documentation capture: synthetic APIs only; no real host or guest access.
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import contracts from '../scripts/capabilities.json' with {type:'json'};
const app=fileURLToPath(new URL('../',import.meta.url)),repo=path.resolve(app,'../..'),output=path.join(repo,'docs/user/images/workflows');
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',network='shared:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const hardware={version:1,controller:'sata',display:'VGA',bootOrder:'c',tpm:'none',nics:[{id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',model:'e1000e',network,mac:'52:54:00:12:34:56'}],disks:[],externalDisks:[]};
const machine={remoteConsoleAvailable:true,id,name:'MyLinuxVM',state:'shut off',managed:true,cpu:2,ram:2048,size:16,media:false,disk:'/home/example/VMs/MyLinuxVM/disk.qcow2',networks:[network],guestProfile:'linux-bios',hardware,ownedDisks:[]};
const machines=[machine],snapshots=[];
const backup={format:'virtufold-vm-backup',version:1,id:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',backend:'direct-qemu',vmId:id,name:machine.name,createdAt:'2027-01-02T10:00:00Z',metadata:{schema:1,networks:[]},files:[{path:'disk.qcow2',bytes:2147483648,sha256:'a'.repeat(64)}]};
const schedules=[{vmId:id,intervalHours:24,retain:3,nextRun:Date.parse('2027-01-03T10:00:00Z'),lastSuccess:Date.parse('2027-01-02T10:00:00Z'),points:[{id:backup.id,bundle:'/home/example/Backups/MyLinuxVM-2027-01-02'}]}];
const host={capacity:{checkedAt:'2026-12-23T12:00:00Z',reserve:{memoryMiB:2048,cpuThreads:1,diskGiB:5},problems:[],cpu:{total:8,assigned:0,budget:7},memory:{totalBytes:16*2**30,availableBytes:12*2**30,assignedBytes:0,budgetBytes:10*2**30},storage:{location:'Synthetic VM storage',totalBytes:512*2**30,availableBytes:400*2**30,budgetBytes:379*2**30}},capabilities:contracts.direct,direct:true,platform:'linux',machines,networkModes:['Offline','Internet (NAT)',network],networks:[{id:network,name:network,label:'MyLab / Workstations',active:true,managed:true,mode:'Shared NAT / DHCP',ranges:[{cidr:'10.40.1.0/24',gateway:'10.40.1.1',dhcp:'10.40.1.4–10.40.1.19'}]},{id:'Offline',name:'Offline',active:true,mode:'Disconnected',ranges:[]},{id:'Internet (NAT)',name:'Internet (NAT)',active:true,mode:'Per-VM NAT',ranges:[]}],vnets:[{id:'vnet-demo',name:'MyLab',cidr:'10.40.0.0/16'}],subnets:[],networkInterfaces:[],nics:[],disks:[{vm:machine.name,target:'vda',kind:'disk',file:machine.disk}],volumes:[],accelerators:[{id:'kvm',available:true,reason:'Hardware acceleration selected for this documentation example'},{id:'tcg',available:true,reason:'Software emulation'}],firmware:{available:true,reason:'Firmware options depend on the installed runtime.'},nativeTpm:{available:false,reason:'This example uses a BIOS guest without TPM.'},guestRequirements:{windows11:{available:false,reason:'Windows 11 requires the supported Windows x64 runtime.'}},isoExample:'/home/example/Downloads/installer.iso'};
host.subnets.push({id:'subnet-demo',vnetId:'vnet-demo',name:'Workstations',cidr:'10.40.1.0/24',networkId:network,networkName:'MyLab / Workstations',mode:'nat',active:true,managed:true,ranges:host.networks[0].ranges});
const iso={file:'/home/example/Downloads/installer.iso',name:'installer.iso'};
const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
const origin='http://127.0.0.1:'+port,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:app,stdio:['ignore','pipe','pipe']});
let browser,serverError='';server.stderr.on('data',b=>{serverError=(serverError+b).slice(-2048);});const errors=[],unexpected=[],images=[];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
try{
 for(let i=0;i<100;i++){if(server.exitCode!==null)throw Error(serverError);try{await fetch(origin);break;}catch{await new Promise(r=>setTimeout(r,100));}}
 browser=await chromium.launch();const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1,reducedMotion:'reduce',locale:'en-GB',timezoneId:'UTC'});await context.addInitScript(()=>localStorage.setItem('virtufold-preview-theme','light'));const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin){unexpected.push(url.origin);return route.abort();}
  if(!url.pathname.startsWith('/api/'))return route.continue();
  const action=url.pathname.split('/').pop();
  if(url.pathname==='/api/host/diagnostics')return route.fulfill({json:{checkedAt:host.capacity.checkedAt,checks:[],networks:{checks:[]}}});
  if(url.pathname==='/api/application/updates')return route.fulfill({json:{supported:false,version:null,pending:false,rollbackAvailable:false}});
  if(url.pathname==='/api/shell/open' && req.postDataJSON()?.terminal===false)return route.fulfill({json:{workspace:'/home/example/VirtuFold/workspaces/network-only',workspaceId:'network-only-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',socket:null,providerAvailable:true,tofuAvailable:true}});
  if(url.pathname==='/api/iac/status')return route.fulfill({json:{job:{id,action:'plan',status:'succeeded',hasChanges:true,log:'Plan: 2 to add, 0 to change, 0 to destroy.',changes:[{address:'virtufold_vnet.lab',actions:['create']},{address:'virtufold_subnet.workstations',actions:['create']}]}}});
  if(url.pathname==='/api/iac/workspaces')return route.fulfill({json:{workspaces:[]}});
  if(url.pathname==='/api/session')return route.fulfill({json:{token:'synthetic-documentation-fixture'}});
  if(url.pathname==='/api/host/inventory')return route.fulfill({json:host});
  if(url.pathname==='/api/persistent-vms')return route.fulfill({json:machines});
  if(url.pathname==='/api/backup-schedules')return route.fulfill({json:{schedules,directory:'/home/example/Backups/VirtuFold/Scheduled',running:false}});
  if(url.pathname==='/api/backups/verify')return route.fulfill({json:backup});
  if(action==='backup-create')return route.fulfill({json:{...backup,bundle:req.postDataJSON().destination}});
  if(action==='snapshots')return route.fulfill({json:snapshots});
  if(url.pathname==='/api/iso-chooser')return route.fulfill({json:{browse:{available:false,reason:'Enter an absolute path on the service host.'},files:[iso]}});
  if(url.pathname==='/api/os-library')return route.fulfill({json:{directory:'/home/example/Downloads/VirtuFold/ISOs',downloads:[]}});
  if(url.pathname==='/api/console/config')return route.fulfill({json:{prerequisite:{available:true,reason:'Use the host account and address shown in your own installation.'}}});
  if(url.pathname==='/api/console/'+id+'/connect')return route.fulfill({status:409,json:{error:'Synthetic documentation capture: no live guest console.'}});
  if(req.method()==='POST'){
   const body=req.postDataJSON()??{};
   if(action==='snapshot-create')snapshots.push({id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',name:body.name,createdAt:'2026-12-23T12:00:00Z'});
   else if(action==='snapshot-restore'){}
   else if(action==='snapshot-delete')snapshots.splice(0);
   else if(url.pathname==='/api/iso-chooser/remember')return route.fulfill({json:iso});
   else {unexpected.push(req.method()+' '+url.pathname);return route.abort();}
   return route.fulfill({json:{accepted:true}});
  }
  unexpected.push(req.method()+' '+url.pathname);return route.fulfill({status:404,json:{error:'Documentation fixture has no handler for this request'}});
 });
 const nav=async name=>{await page.getByRole('navigation',{name:'Resource navigation'}).getByRole('button',{name,exact:true}).click();};
 const shot=async (name,locator)=>{await page.evaluate(()=>document.fonts.ready);await page.mouse.move(1435,990);const file=name+'.png';if(locator)await locator.screenshot({path:path.join(output,file),animations:'disabled'});else await page.screenshot({path:path.join(output,file),fullPage:true,animations:'disabled'});images.push({file,sha256:hash(await readFile(path.join(output,file)))});};
 await mkdir(output,{recursive:true});await page.goto(origin);await expect(page.locator('.metric-card strong').first()).toHaveText('1');await expect(page.locator('.theme-light img.brand-mark')).toBeVisible();await shot('lab-overview');
 await nav('Virtual Machines');await expect(page.getByRole('button',{name:machine.name,exact:true})).toBeVisible();await shot('vm-inventory');await page.getByRole('button',{name:machine.name,exact:true}).click();await shot('vm-overview');
 await page.getByRole('button',{name:'Clone VM',exact:true}).click();await page.getByLabel('Clone name',{exact:true}).fill('MyLinuxClone');await shot('clone-review',page.locator('.vm-lifecycle-actions'));await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.getByRole('button',{name:'Grow system disk',exact:true}).click();await page.getByLabel('New system disk size (GiB)',{exact:true}).fill('32');await shot('disk-growth',page.locator('.vm-lifecycle-actions'));await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.getByRole('button',{name:'Backups',exact:true}).click();await expect(page.getByRole('heading',{name:'Scheduled offline backups',exact:true})).toBeVisible();await page.getByLabel('New backup folder',{exact:true}).fill('/home/example/Backups/MyLinuxVM-2027-01-02');await shot('backup-create');
 await page.getByRole('button',{name:'Create verified backup',exact:true}).click();await expect(page.getByText('Backup created and verified.',{exact:false})).toBeVisible();await shot('backup-verified');
 await nav('Virtual Machines');await page.getByRole('button',{name:'Restore backup',exact:true}).click();await page.getByLabel('Existing backup folder',{exact:true}).fill('/home/example/Backups/MyLinuxVM-2027-01-02');await page.getByRole('button',{name:'Verify backup',exact:true}).click();await expect(page.getByRole('button',{name:'Restore stopped VM',exact:true})).toBeDisabled();await shot('restore-review');
 await nav('Virtual Machines');await page.getByRole('button',{name:machine.name,exact:true}).click();
 const menu=page.getByRole('navigation',{name:machine.name+' sections'});
 for(const [section,file] of [['Installation media','installation-media'],['Resource visualizer','vm-topology'],['Configuration','hardware'],['Connect','connect']]){
  await menu.getByRole('button',{name:section,exact:true}).click();if(section==='Configuration')await page.getByText('Edit hardware',{exact:true}).click();await shot(file);
 }
 machine.state='running';await page.getByRole('button',{name:'Refresh VMs',exact:true}).click();await expect(page.locator('.remote-access')).toBeVisible();await shot('remote-viewing');machine.state='shut off';await page.getByRole('button',{name:'Refresh VMs',exact:true}).click();
 await nav('Virtual Machines');await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByLabel('VM name',{exact:true}).fill('NewLinuxVM');await page.getByLabel('Accelerator',{exact:true}).selectOption('kvm');
 for(const [step,file] of [['Basics','create-basics'],['Firmware','create-firmware'],['Disks','create-disks'],['Networking','create-networking'],['Hardware','create-hardware'],['Installation','create-installation'],['Console','create-console'],['Review + create','create-review']]){
  await page.getByRole('navigation',{name:'Create VM steps'}).getByRole('button',{name:step,exact:true}).click();
  if(step==='Networking')await page.getByLabel('Virtual network',{exact:true}).selectOption(network);
  if(step==='Installation')await page.getByLabel('Installer ISO',{exact:true}).fill(iso.file);
  await shot(file);
 }
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await nav('Images');await expect(page.getByLabel('Installer ISO',{exact:true})).toBeVisible();await page.getByLabel('Installer ISO',{exact:true}).fill(iso.file);await shot('images');
 await nav('Settings');await shot('appearance');
 await nav('Virtual Networks');await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByLabel('VNet name',{exact:true}).fill('NewLab');await page.getByLabel('VNet address space (CIDR)',{exact:true}).fill('10.50.0.0/16');await shot('create-vnet');
 await nav('Subnets');await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByLabel('Parent VNet',{exact:true}).selectOption('vnet-demo');await page.getByLabel('Subnet name',{exact:true}).fill('Applications');await page.getByLabel('Subnet (CIDR)',{exact:true}).fill('10.40.2.0/24');await page.getByLabel('Subnet mode',{exact:true}).selectOption('nat');await shot('create-subnet');
 await nav('Network interfaces');await page.getByLabel('NIC name',{exact:true}).fill('AppNetwork');await page.getByLabel('NIC network',{exact:true}).selectOption(network);await shot('network-interfaces');
 await nav('Disks');await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByLabel('Capacity (GiB)',{exact:true}).fill('8');await shot('create-data-disk');
 await nav('Virtual Machines');await page.getByRole('button',{name:'Import',exact:true}).click();await page.getByLabel('Source file on host',{exact:true}).fill('/home/example/VMs/Imported/Imported.vdi');await page.getByLabel('Imported VM name',{exact:true}).fill('ImportedLinux');await shot('import-source');await page.getByRole('button',{name:'Next',exact:true}).click();await page.getByLabel('Import accelerator',{exact:true}).selectOption('kvm');await shot('import-destination');await page.getByRole('button',{name:'Next',exact:true}).click();await shot('import-review');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Cancel',exact:true}).click();await page.getByRole('button',{name:machine.name,exact:true}).click();await page.getByRole('button',{name:'Snapshots',exact:true}).click();await expect(page.getByText('No snapshots.',{exact:true})).toBeVisible();await page.getByLabel('Snapshot name',{exact:true}).fill('Before system update');await shot('snapshots-create');await page.getByRole('button',{name:'Create snapshot',exact:true}).click();await expect(page.getByRole('button',{name:'Restore Before system update',exact:true})).toBeVisible();await shot('snapshots-list');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Restore Before system update',exact:true}).click();await expect(page.getByText('Snapshot restored. Review the VM configuration before starting.',{exact:true})).toBeVisible();await shot('snapshots-restore');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete Before system update',exact:true}).click();await expect(page.getByText('No snapshots.',{exact:true})).toBeVisible();await shot('snapshots-delete');
 await nav('VM overview');await page.getByRole('button',{name:'Open terminal',exact:true}).click();await page.getByLabel('Sample configuration').selectOption('network-vm');await shot('terminal');await page.getByLabel('Sample configuration').selectOption('two-vm-lab');await shot('automated-lab');await page.getByRole('button',{name:'Close terminal',exact:true}).click();
 await nav('OpenTofu automation');await page.getByLabel('Sample configuration').selectOption('network-only');await page.getByRole('button',{name:'Open workspace',exact:true}).click();await expect(page.getByRole('cell',{name:'virtufold_vnet.lab',exact:true})).toBeVisible();await shot('opentofu-plan');await page.screenshot({path:path.join(repo,'docs/user/screenshots/opentofu-plan.png'),fullPage:true});
 await page.getByRole('button',{name:'Close terminal',exact:true}).click();
 host.networks.push(...[42,43].map((tag,index)=>({id:'shared:'+['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'][index],name:index?'Backup':'Studio',label:index?'Backup':'Studio',active:true,managed:true,mode:'Host-local access VLAN',nic:'Local switch',vlanTags:[tag],ranges:[]})));
 await nav('Virtual Networks');await expect(page.getByRole('cell',{name:'Studio',exact:true})).toBeVisible();await shot('vlan-management');await page.getByRole('row').filter({has:page.getByRole('cell',{name:'Studio',exact:true})}).getByRole('button',{name:'Edit VLAN ID',exact:true}).click();await page.getByLabel('New VLAN ID',{exact:true}).fill('44');await shot('vlan-edit');
 assert.deepEqual(errors,[],'Browser errors during documentation capture');assert.deepEqual(unexpected,[],'Unexpected network requests during synthetic capture');
 const sourceFiles={};for(const file of ['apps/desktop/src/main.tsx','apps/desktop/src/style.css','apps/desktop/src/HostCapacity.tsx','apps/desktop/src/VmImport.tsx','apps/desktop/src/VmSnapshots.tsx','apps/desktop/src/VmBackups.tsx','apps/desktop/src/VmLifecycleActions.tsx','apps/desktop/src/VmSchedules.tsx','apps/desktop/src/HostNetworkOptions.tsx','apps/desktop/src/IacPanel.tsx','apps/desktop/src/CloudShell.tsx','apps/desktop/tests/capture-user-guides.mjs'])sourceFiles[file]=hash(await readFile(path.join(repo,file)));
 const reportDirectory=path.join(app,'test-evidence');await mkdir(reportDirectory,{recursive:true});
 await writeFile(path.join(reportDirectory,'user-guide-capture.json'),JSON.stringify({scope:'Synthetic rendered UI documentation; not native guest or API acceptance evidence',apiMocked:true,realHostMutations:false,guestOsBooted:false,credentialsCaptured:false,created:new Date().toISOString(),sourceRevision:execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim(),sourceFiles,viewport:{width:1440,height:1000},images:images.sort((a,b)=>a.file.localeCompare(b.file))},null,2)+'\n');
 await writeFile(path.join(output,'capture.json'),await readFile(path.join(reportDirectory,'user-guide-capture.json')));
 for(const name of ['vlan-management','vlan-edit'])await writeFile(path.join(repo,'docs/user/screenshots',name+'.png'),await readFile(path.join(output,name+'.png')));
 console.log('Captured '+images.length+' current workflow screenshots; all API requests were mocked.');
}finally{await browser?.close();server.kill();await once(server,'exit').catch(()=>{});}
