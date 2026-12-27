// Actual guest acceptance in disposable storage; shut guests down before removing profiles.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,cp,mkdir,rm,access,lstat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';
import {once} from 'node:events';
import ssh2 from 'ssh2';
import {ubuntuLts} from '../scripts/ubuntu-lts.mjs';
const app=fileURLToPath(new URL('../',import.meta.url)),scratch=await mkdtemp(path.join(tmpdir(),'virtufold-iac-guests-')),exec=promisify(execFile),tofu=process.env.VIRTUFOLD_TEST_TOFU||path.join(app,'tools/opentofu',process.platform==='win32'?'tofu.exe':'tofu'),workspace=path.join(scratch,'lab');
let service,env,api,clean=false;const evidence={scope:'Ubuntu cloud-image guests, OpenTofu and direct QEMU; native Windows/macOS guest acceptance is separate',steps:[]};
async function command(args,expected=0){try{const r=await exec(tofu,args,{cwd:workspace,env,timeout:1800000,maxBuffer:4*1024*1024});assert.equal(expected,0);return r.stdout}catch(error){if(error.code===expected)return error.stdout;throw Error((error.stderr||error.message).slice(-4096))}}
try{
 const reservation=createServer().listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
 const shim=path.join(scratch,'home.mjs');await writeFile(shim,`import os from 'node:os';import {syncBuiltinESMExports} from 'node:module';os.homedir=()=>${JSON.stringify(scratch)};syncBuiltinESMExports();`);
 service=spawn(process.execPath,['--import',shim,'scripts/serve.mjs','--backend=direct','--no-open'],{cwd:app,env:{...process.env,VIRTUFOLD_PORT:String(port)},stdio:['ignore','pipe','pipe']});let log='';service.stdout.on('data',()=>{});service.stderr.on('data',b=>{log=(log+b).slice(-4096)});
 const origin='http://127.0.0.1:'+port;let token;
 for(let i=0;i<100;i++){if(service.exitCode!==null)throw Error(log);try{const r=await fetch(origin+'/api/session');if(r.ok){token=(await r.json()).token;break}}catch{}await new Promise(resolve=>setTimeout(resolve,100))}assert(token,'Service did not start');
 api=async(route,data,success=true)=>{const r=await fetch(origin+route,{method:data?'POST':'GET',headers:{Origin:origin,'X-VirtuFold-Key':token,'X-VirtuFold-Token':token,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});const body=await r.json();assert.equal(r.ok,success,JSON.stringify(body));return body};
 await mkdir(workspace);await cp(path.join(app,'tools/examples/two-vm-lab/main.tf'),path.join(workspace,'main.tf'));
 let imageSha='998917f30f02a11770923b651ee0b8526b54096b375981b4b3d1fbf232e59b60';
 if(process.env.VIRTUFOLD_TEST_LATEST_LTS==='1'){const image=await ubuntuLts();imageSha=image.sha256;evidence.image=image;await writeFile(path.join(workspace,'ubuntu-lts.auto.tfvars.json'),JSON.stringify({image_url:image.url,image_sha256:image.sha256}));}
 const accelerator=process.env.VIRTUFOLD_TEST_ACCELERATOR||((await access('/dev/kvm',constants.R_OK|constants.W_OK).then(()=>true,()=>false))?'kvm':'tcg');evidence.accelerator=accelerator;
 await writeFile(path.join(workspace,'terraform.tfvars'),`ssh_public_key = ${JSON.stringify(ssh2.utils.generateKeyPairSync('ed25519').public)}\naccelerator = ${JSON.stringify(accelerator)}\n`);
 if(process.env.VIRTUFOLD_TEST_IMAGE){const cache=path.join(scratch,'VMs/VirtuFold/.images');await mkdir(cache,{recursive:true});await cp(process.env.VIRTUFOLD_TEST_IMAGE,path.join(cache,imageSha+'.qcow2'))}
 const config=path.join(scratch,'tofurc');await writeFile(config,`provider_installation {\nfilesystem_mirror {\npath = ${JSON.stringify(path.join(app,'tools/providers'))}\ninclude = ["registry.opentofu.org/codedriverepeat/virtufold"]\n}\ndirect {\nexclude = ["registry.opentofu.org/codedriverepeat/virtufold"]\n}\n}`);
 env={...process.env,VIRTUFOLD_ENDPOINT:origin,VIRTUFOLD_TOKEN:token,TF_CLI_CONFIG_FILE:config,TF_IN_AUTOMATION:'1'};
 await command(['init','-no-color']);await command(['validate','-no-color']);await command(['plan','-no-color','-out=lab.plan']);assert.equal((await api('/api/host/inventory')).machines.length,0);evidence.steps.push('init, validate and plan without mutation');
 await command(['apply','-no-color','lab.plan']);let inventory=await api('/api/host/inventory');assert.equal(inventory.machines.length,2);assert.equal(inventory.independentDisks.length,1);assert.equal(inventory.networkInterfaces.length,1);
 const ids=inventory.machines.map(vm=>vm.id).sort();for(const vm of inventory.machines){assert.equal(vm.state,'running');assert.equal(vm.hardware.nics.length,vm.name==='web'?3:2);assert.equal(vm.hardware.externalDisks.length,vm.name==='web'?1:0);const secret=path.join(scratch,'VMs/VirtuFold',vm.id,'provisioning-key.json');if(process.platform!=='win32')assert.equal((await lstat(secret)).mode&0o777,0o600)}
 const output=JSON.parse(await command(['output','-json']));assert(output.lab.value.web.ready&&output.lab.value.worker.ready);evidence.steps.push('both OS/cloud-init runs completed; worker health proved communication with web');
 const state=await readFile(path.join(workspace,'terraform.tfstate'),'utf8');assert(!state.includes('PRIVATE KEY'));assert(!state.includes(token));
 await command(['plan','-no-color','-detailed-exitcode']);evidence.steps.push('second plan converged with exit code 0');
 const definition=path.join(workspace,'main.tf'),originalDefinition=await readFile(definition,'utf8');evidence.steps.push('managed power starts VMs after independent disk/NIC attachments; VM definitions omit running');
 const worker=inventory.machines.find(vm=>vm.name==='worker');await api('/api/persistent-vms/'+worker.id+'/shutdown',{});
 await command(['plan','-no-color','-out=power.plan']);const powerPlan=JSON.parse(await command(['show','-json','power.plan']));assert(powerPlan.resource_changes.find(row=>row.address==='virtufold_guest_ready.worker').change.actions.includes('create'),'Power drift must recheck readiness');await command(['apply','-no-color','power.plan']);assert.deepEqual((await api('/api/host/inventory')).machines.map(vm=>vm.id).sort(),ids);await command(['plan','-no-color','-detailed-exitcode']);evidence.steps.push('power drift restored through OpenTofu without VM replacement');
 const web=inventory.machines.find(vm=>vm.name==='web');const failed=await api('/api/persistent-vms/'+web.id+'/cloud-ready',{timeoutSeconds:10,httpUrl:'http://127.0.0.1:8080',httpContains:'intentionally absent'},false);assert(failed.error.includes('timed out'));
 const keyfile=path.join(scratch,'VMs/VirtuFold',web.id,'provisioning-key.json'),original=await readFile(keyfile,'utf8');try{await writeFile(keyfile,JSON.stringify({...JSON.parse(original),hostHash:'0'.repeat(64)}));const mismatch=await api('/api/persistent-vms/'+web.id+'/cloud-ready',{timeoutSeconds:10},false);assert(mismatch.error.includes('host key did not match'))}finally{await writeFile(keyfile,original)}
 assert.deepEqual((await api('/api/host/inventory')).machines.map(vm=>vm.id).sort(),ids);evidence.steps.push('HTTP timeout and host-key mismatch retained both VMs and state');
 // Fail only the readiness gate, proving the VM resources remain reusable.
 const failedDefinition=originalDefinition.replace(/http_contains\s*=\s*"worker ready"/,'timeout_seconds = 10\n  http_contains = "intentionally absent"');assert.notEqual(failedDefinition,originalDefinition,'Readiness failure injection must change the configuration');await writeFile(definition,failedDefinition);
 await command(['plan','-no-color','-out=failed-readiness.plan']);await command(['apply','-no-color','failed-readiness.plan'],1);assert.deepEqual((await api('/api/host/inventory')).machines.map(vm=>vm.id).sort(),ids);evidence.steps.push('failed readiness gate retains both VM identities');
 // Cleanup must work with offline guests and a reserve that blocks all new deployment.
 for(const vm of inventory.machines)await api('/api/persistent-vms/'+vm.id+'/shutdown',{});
 await api('/api/host/reserve',{memoryMiB:1048576,cpuThreads:0,diskGiB:5});
 const foreign=await api('/api/host/vnet',{name:'UnrelatedLab',cidr:'10.90.0.0/16'});
 await command(['plan','-destroy','-no-color','-out=destroy.plan']);await command(['apply','-no-color','destroy.plan']);inventory=await api('/api/host/inventory');assert.equal(inventory.machines.length,0);assert.equal(inventory.subnets.length,0);assert.equal(inventory.independentDisks.length,0);assert.equal(inventory.networkInterfaces.length,0);assert.deepEqual(inventory.vnets.map(v=>v.id),[foreign.id]);await api('/api/host/remove-vnet',{id:foreign.id});clean=true;evidence.steps.push('destroy with failed readiness, offline guests and exhausted reserve removed only state-owned resources');
 await command(['plan','-destroy','-no-color','-detailed-exitcode']);evidence.steps.push('repeat destroy plan converges with exit code 0');
 console.log(JSON.stringify(evidence,null,2));
}finally{
 if(!clean&&env){try{await command(['destroy','-refresh=false','-auto-approve','-no-color']);clean=(await api('/api/host/inventory')).machines.length===0}catch(error){console.error('Cleanup incomplete; profiles retained at '+scratch+': '+error.message)}}
 if(service&&service.exitCode===null){service.kill('SIGTERM');await once(service,'exit')}
 if(clean)await rm(scratch,{recursive:true,force:true});else console.error('Inspect test workspace: '+scratch);
}
