import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createServer} from 'node:net';
import {once} from 'node:events';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {withUpdateMaintenance,assertUpdateQuiescent,registerManager,applicationState} from '../scripts/update-quiescence.mjs';
import {launchSupervisor,contact} from '../scripts/session.mjs';
async function home(t){const root=await mkdtemp(path.join(tmpdir(),'virtufold-maintenance-'));t.after(()=>rm(root,{recursive:true,force:true}));return root;}

test('manager startup and maintenance cannot overlap; update health children remain visible',async t=>{
 const root=await home(t);const release=await registerManager(root);
 await assert.rejects(withUpdateMaintenance(root,()=>assertUpdateQuiescent(root,{backend:'direct'})),/manager.*active/i);
 await release();
 await withUpdateMaintenance(root,async()=>{
  await assertUpdateQuiescent(root,{backend:'direct'});
  await assert.rejects(registerManager(root),/maintenance is already running/);
  const releaseHealth=await registerManager(root,{health:true});
  await assert.rejects(assertUpdateQuiescent(root,{backend:'direct'}),/manager.*active/i);
  await releaseHealth();await assertUpdateQuiescent(root,{backend:'direct'});
 });
 const orphanHealth=await registerManager(root,{health:true});
 await assert.rejects(registerManager(root),/health process.*active/i);await orphanHealth();
 const next=await registerManager(root);await next();
});

test('older manager listeners block maintenance without receiving any credentials',async t=>{
 const root=await home(t),directory=path.join(root,'.virtufold','instances');await mkdir(directory,{recursive:true,mode:0o700});
 const server=createServer(socket=>socket.destroy());server.listen(0,'127.0.0.1');await once(server,'listening');
 try{
  await writeFile(path.join(directory,server.address().port+'.json'),'private old descriptor');
  await assert.rejects(assertUpdateQuiescent(root,{backend:'direct'}),/Quit every/);
 }finally{await new Promise(resolve=>server.close(resolve));}
 await assertUpdateQuiescent(root,{backend:'direct'});
});

test('VM, TPM and incomplete-operation state block updates without deleting guest data',async t=>{
 const root=await home(t),id=randomUUID(),dir=path.join(root,'VMs','VirtuFold',id);await mkdir(dir,{recursive:true});
 await writeFile(path.join(dir,'machine.json'),JSON.stringify({id}));await writeFile(path.join(dir,'disk.qcow2'),'guest state');
 await mkdir(path.join(dir,'running.lock'));await assert.rejects(assertUpdateQuiescent(root,{backend:'direct'}),/Virtual machine.*active/);
 await rm(path.join(dir,'running.lock'),{recursive:true});await mkdir(path.join(dir,'tpm-state','.active'),{recursive:true});
 await assert.rejects(assertUpdateQuiescent(root,{backend:'direct'}),/Virtual TPM.*active/);await rm(path.join(dir,'tpm-state','.active'),{recursive:true});
 await writeFile(path.join(root,'VMs','VirtuFold','.restore-'+id+'.json'),'preserve journal');
 await assert.rejects(assertUpdateQuiescent(root,{backend:'direct'}),/interrupted VM/);await access(path.join(dir,'disk.qcow2'));
});

test('libvirt managed running guests and interrupted records block update admission',async t=>{
 const root=await home(t),registry=path.join(root,'registry'),id=randomUUID();await mkdir(registry);
 await writeFile(path.join(registry,id+'.json'),JSON.stringify({id,phase:'ready'}));
 const options={backend:'libvirt',registry,vir:async()=>id};
 await assert.rejects(assertUpdateQuiescent(root,options),/Shut down managed libvirt/);
 await assertUpdateQuiescent(root,{...options,vir:async()=>''});
 await writeFile(path.join(registry,id+'.json'),JSON.stringify({id,phase:'creating'}));
 await assert.rejects(assertUpdateQuiescent(root,{...options,vir:async()=>''}),/interrupted libvirt/);
});

test('authorized maintenance stops only authenticated idle owned network workers',async t=>{
 const root=await home(t),id=randomUUID(),dir=path.join(root,'VMs','VirtuFold','networks',id);await mkdir(dir,{recursive:true});let running=false;
 t.after(async()=>{if(running)await contact(dir,id,'shutdown').catch(()=>{});});
 await launchSupervisor(dir,id,process.execPath,[{id,mode:'isolated'}],'./network-switch.mjs');running=true;
 await assert.rejects(assertUpdateQuiescent(root,{backend:'direct'}),/Stop idle shared-network/);
 await withUpdateMaintenance(root,()=>assertUpdateQuiescent(root,{backend:'direct',stopIdleNetworks:true}));running=false;
 await assert.rejects(access(path.join(dir,'running.lock')),{code:'ENOENT'});
});
