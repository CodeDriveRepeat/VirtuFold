// Opt-in real OpenTofu + real direct-QEMU API acceptance; disposable OS homedir shim, no guest boot.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,cp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';
import {once} from 'node:events';
const app=fileURLToPath(new URL('../',import.meta.url)),scratch=await mkdtemp(path.join(tmpdir(),'virtufold-iac-live-')),exec=promisify(execFile),tofu=process.env.VIRTUFOLD_TEST_TOFU||path.join(app,'tools/opentofu',process.platform==='win32'?'tofu.exe':'tofu');
let service,browser;const evidence={scope:'Real OpenTofu CLI and disposable direct-QEMU service; creates stopped BIOS VM using synthetic test media, no guest OS boot or native Windows/macOS qualification',steps:[]};
async function command(args,env,cwd,expected=0){try{const r=await exec(tofu,args,{cwd,env,timeout:120000,maxBuffer:4*1024*1024});assert.equal(expected,0,r.stdout);return r.stdout;}catch(e){if(e.code===expected)return (e.stdout||'')+'\n'+(e.stderr||'');throw Error((e.stdout||'')+'\n'+(e.stderr||e.message));}}
try{
 const reservation=createServer().listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(r=>reservation.close(r));
 const shim=path.join(scratch,'isolated-home.mjs');await writeFile(shim,`import os from 'node:os';import {syncBuiltinESMExports} from 'node:module';os.homedir=()=>${JSON.stringify(scratch)};syncBuiltinESMExports();`);
 service=spawn(process.execPath,['--import',shim,'scripts/serve.mjs','--backend=direct','--no-open'],{cwd:app,env:{...process.env,VIRTUFOLD_PORT:String(port),PATH:(path.isAbsolute(tofu)?path.dirname(tofu)+path.delimiter:'')+process.env.PATH},stdio:['ignore','pipe','pipe']});let log='';service.stderr.on('data',b=>{log+=b});service.stdout.on('data',()=>{});
 const origin='http://127.0.0.1:'+port;let token;
 for(let i=0;i<150;i++){if(service.exitCode!==null)throw Error(log);try{const r=await fetch(origin+'/api/session');if(r.ok){token=(await r.json()).token;break;}}catch{}await new Promise(r=>setTimeout(r,100));}assert(token,'Service did not start');
 const api=async(route,data)=>{const r=await fetch(origin+route,{method:data?'POST':'GET',headers:{Origin:origin,'X-VirtuFold-Key':token,'X-VirtuFold-Token':token,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});const body=await r.json();assert(r.ok,JSON.stringify(body));return body;};
 const workspace=path.join(scratch,'lab');await mkdir(workspace);await cp(path.resolve(app,'../../docs/user/examples/network-vm/main.tf'),path.join(workspace,'main.tf'));
 const iso=path.join(scratch,'synthetic.iso'),media=Buffer.alloc(65536);media.write('CD001',32769);await writeFile(iso,media);
 await writeFile(path.join(workspace,'terraform.tfvars'),`iso_path = ${JSON.stringify(iso)}\naccelerator = "tcg"\n`);
 const config=path.join(scratch,'tofurc');await writeFile(config,`provider_installation {\nfilesystem_mirror {\npath = ${JSON.stringify(path.join(app,'tools/providers'))}\ninclude = ["registry.opentofu.org/codedriverepeat/virtufold"]\n}\ndirect {\nexclude = ["registry.opentofu.org/codedriverepeat/virtufold"]\n}\n}`);
 const env={...process.env,VIRTUFOLD_ENDPOINT:origin,VIRTUFOLD_TOKEN:token,TF_CLI_CONFIG_FILE:config,TF_IN_AUTOMATION:'1'};
 await command(['init','-no-color'],env,workspace);await command(['validate','-no-color'],env,workspace);evidence.steps.push('init and validate');
 let inventory=await api('/api/host/inventory');assert.equal(inventory.machines.length,0);await command(['plan','-no-color','-out=lab.plan'],env,workspace);assert.equal((await api('/api/host/inventory')).machines.length,0);evidence.steps.push('plan does not create resources');
 await command(['apply','-no-color','lab.plan'],env,workspace);inventory=await api('/api/host/inventory');assert.equal(inventory.machines.length,1);assert.equal(inventory.vnets.length,1);assert.equal(inventory.subnets.length,1);assert.equal(inventory.machines[0].state,'shut off');evidence.steps.push('apply creates one VNet, subnet and stopped VM');
 await command(['plan','-no-color','-detailed-exitcode'],env,workspace);await command(['apply','-no-color','-auto-approve'],env,workspace);assert.equal((await api('/api/host/inventory')).machines[0].id,inventory.machines[0].id);evidence.steps.push('second plan and repeated apply converge without duplicate resources');
 const machine=inventory.machines[0];await api('/api/persistent-vms/'+machine.id+'/configure',{cpu:3,ram:machine.ram,hardware:machine.hardware});const drift=await command(['plan','-no-color'],env,workspace,1);assert(drift.includes('prevent_destroy'));evidence.steps.push('portal CPU drift detected; prevent_destroy blocks replacement');
 let tf=await readFile(path.join(workspace,'main.tf'),'utf8');tf=tf.replace('lifecycle { prevent_destroy = true }','');await writeFile(path.join(workspace,'main.tf'),tf);
 const foreign=await api('/api/host/vnet',{name:'UnrelatedLab',cidr:'10.90.0.0/16'});
 await command(['plan','-destroy','-no-color','-out=destroy.plan'],env,workspace);await command(['apply','-no-color','destroy.plan'],env,workspace);
 inventory=await api('/api/host/inventory');assert.equal(inventory.machines.length,0);assert.equal(inventory.subnets.length,0);assert.deepEqual(inventory.vnets.map(v=>v.id),[foreign.id]);evidence.steps.push('destroy removes only state-owned resources in dependency order');
 await api('/api/host/remove-vnet',{id:foreign.id});

 const {chromium}=await import('@playwright/test');browser=await chromium.launch();const page=await browser.newPage({viewport:{width:1440,height:1000}});let output='';const browserErrors=[];page.on('console',message=>{if(message.type()==='error')browserErrors.push(message.text());});page.on('pageerror',e=>browserErrors.push(e.message));page.on('websocket',ws=>ws.on('framereceived',event=>{output+=String(event.payload);}));
 await page.goto(origin+'/#'+token);await page.getByRole('button',{name:'Open terminal',exact:true}).click();await page.getByLabel('Sample configuration').selectOption('network-only');await page.getByRole('button',{name:'Start terminal',exact:true}).click();
 await page.getByText('Connected to the local host shell.',{exact:true}).waitFor();
 const input=page.locator('.xterm-helper-textarea');await input.waitFor({state:'attached'});
 const shellCommand=async(command,label)=>{console.log('Terminal step: '+label);output='';await input.pressSequentially(command+`; printf '\\nVF_DONE_${label}:%s\\n' "$?"`);await input.press('Enter');for(let i=0;i<1200;i++){if(output.includes('VF_DONE_'+label+':0'))return;await new Promise(r=>setTimeout(r,100));}throw Error('Terminal command did not succeed: '+label+' '+output);};
 await shellCommand('tofu init -no-color','INIT');await shellCommand('tofu validate -no-color','VALIDATE');await shellCommand('tofu plan -no-color -out=network.plan','PLAN');assert.equal((await api('/api/host/inventory')).vnets.length,0);
 await shellCommand('tofu apply -no-color network.plan','APPLY');assert.equal((await api('/api/host/inventory')).subnets.length,1);await shellCommand('tofu plan -no-color -detailed-exitcode','CONVERGE');await shellCommand('tofu destroy -no-color -auto-approve','DESTROY');assert.equal((await api('/api/host/inventory')).vnets.length,0);
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Close terminal',exact:true}).click();assert.deepEqual(browserErrors,[],'Browser errors or CSP violations');evidence.steps.push('real browser terminal: init, validate, plan without mutation, apply, converged plan and destroy through PTY/WebSocket');

 await page.getByRole('button',{name:'OpenTofu automation',exact:true}).click();await page.getByLabel('Sample configuration').selectOption('network-only');await page.getByRole('button',{name:'Open workspace',exact:true}).click();await page.getByRole('region',{name:'OpenTofu workspace'}).waitFor();
 const action=async(button,status)=>{await page.getByRole('button',{name:button,exact:true}).click();await page.getByRole('status').filter({hasText:status}).waitFor({timeout:120000});};
 await action('Preview changes','Change preview: succeeded');assert.equal((await api('/api/host/inventory')).vnets.length,0);await page.getByRole('cell',{name:'virtufold_vnet.lab',exact:true}).waitFor();
 await page.screenshot({path:path.resolve(app,'../../docs/user/screenshots/opentofu-plan.png'),fullPage:true});
 page.once('dialog',dialog=>dialog.accept());await action('Apply reviewed plan','Apply: succeeded');assert.equal((await api('/api/host/inventory')).subnets.length,1);
 await action('Preview changes','No changes needed');await action('Preview teardown','Teardown preview: succeeded');page.once('dialog',dialog=>dialog.accept());await action('Apply teardown plan','Apply: succeeded');assert.equal((await api('/api/host/inventory')).vnets.length,0);
 await action('Preview teardown','No changes needed');assert.deepEqual(browserErrors,[],'Managed OpenTofu browser errors');evidence.steps.push('managed browser workflow: saved plan without mutation, reviewed apply, no-op convergence, owned teardown and repeat teardown');
 console.log(JSON.stringify(evidence,null,2));
}finally{await browser?.close();if(service&&service.exitCode===null){service.kill('SIGTERM');await once(service,'exit');}await rm(scratch,{recursive:true,force:true});}
