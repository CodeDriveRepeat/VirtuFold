import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

test("ISO provisioning rolls back its volumes after failed definition and preserves foreign storage", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "virtufold-iso-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  process.env.XDG_STATE_HOME = dir;
  const { persistentVMs, validate } =
    await import("../scripts/persistent-vms.mjs");
  const iso = path.join(dir, "install.iso");
  const config = { name: "lab-01", iso, cpu: 2, ram: 2048, size: 16, network: "default" };
  for (const invalid of [
    { name: "a</name>" },
    { size: -1 },
    { port: 65536 },
    { cpu: 0 },
    { iso: "../bad.iso" },
  ])
    assert.throws(() => validate({ ...config, ...invalid }));
  await writeFile(iso, "invalid");
  await assert.rejects(
    persistentVMs("create", null, config, () => assert.fail()),
    /ISO 9660/,
  );
  const data = Buffer.alloc(33000);
  data.write("CD001", 32769);
  await writeFile(iso, data);
  const volumes = new Set(["foreign.qcow2"]);
  async function vir(cmd, arg, extra) {
    if (cmd === "pool-info") return "Capacity: 1099511627776\nAvailable: 1099511627776";
    if (cmd === "net-list") return "default";
    if (cmd === "vol-create-as") volumes.add(extra);
    if (cmd === "vol-path") return "/pool/" + arg;
    if (cmd === "vol-delete") volumes.delete(arg);
    if (cmd === "define") throw Error("definition rejected");
    return "";
  }
  await assert.rejects(
    persistentVMs("create", null, config, vir),
    /definition rejected/,
  );
  assert.deepEqual([...volumes], ["foreign.qcow2"]);
  assert.deepEqual(await readdir(path.join(dir, "virtufold/machines")), []);
});

test('interrupted removal resumes after undefine and one deleted volume',async(t)=>{
 const registry=await mkdtemp(path.join(tmpdir(),'virtufold-recovery-'));t.after(()=>rm(registry,{recursive:true,force:true}));
 const {persistentVMs}=await import('../scripts/persistent-vms.mjs');
 const id='11111111-1111-4111-8111-111111111111',row={id,name:'owned',disk:'/pool/owned.qcow2',iso:'/pool/owned.iso',phase:'ready'};
 await writeFile(path.join(registry,id+'.json'),JSON.stringify(row));
 let exists=true,failed=false;const vols=new Map([['virtufold-'+id+'.qcow2',row.disk],['virtufold-'+id+'.iso',row.iso]]);const checks=[];
 const options={registry,storageCheck:async paths=>checks.push(paths)};
 async function vir(cmd,arg,...args){
  if(cmd==='list')return exists?id:'';
  if(cmd==='domname')return row.name;if(cmd==='domstate')return 'shut off';
  if(cmd==='vol-list'){assert.equal(args.includes('--name'),false);return ' Name Path\n-------------\n'+[...vols].map(([name,file])=>name+' '+file).join('\n');}if(cmd==='vol-path')return vols.get(arg);
  if(cmd==='undefine'){exists=false;return '';}
  if(cmd==='vol-delete'){if(arg.endsWith('.iso')&&!failed){failed=true;throw Error('injected deletion failure');}vols.delete(arg);}
  return '';
 }
 await assert.rejects(persistentVMs('remove',id,null,vir,options),/injected/);assert.equal(exists,false);assert.equal(vols.size,1);
 const entries=await persistentVMs('list',null,null,vir,options);assert.equal(entries[0].state,'unknown');assert.equal(entries[0].recoverableRemoval,true);
 await persistentVMs('remove',id,null,vir,options);assert.equal(vols.size,0);assert.deepEqual(await readdir(registry),[]);assert.ok(checks.length>=3);
});

test('corrupt registry entry is isolated and unknown storage identity blocks recovery',async(t)=>{
 const registry=await mkdtemp(path.join(tmpdir(),'virtufold-corrupt-'));t.after(()=>rm(registry,{recursive:true,force:true}));
 const {persistentVMs}=await import('../scripts/persistent-vms.mjs');
 const id='22222222-2222-4222-8222-222222222222';
 await writeFile(path.join(registry,id+'.json'),'{invalid');
 const list=await persistentVMs('list',null,null,()=>assert.fail('no host call'),{registry});assert.equal(list.length,1);assert.equal(list[0].state,'unknown');assert.equal(list[0].recoverableRemoval,false);
 await writeFile(path.join(registry,id+'.json'),JSON.stringify({id,name:'owned',phase:'creating',pendingVolume:'virtufold-'+id+'.qcow2'}));
 await assert.rejects(persistentVMs('remove',id,null,()=>assert.fail('no host call'),{registry}),/manual identity/);
 await writeFile(path.join(registry,id+'.json'),JSON.stringify({id,name:'owned',phase:'removing',disk:'/expected',iso:null}));
 await assert.rejects(persistentVMs('remove',id,null,async cmd=>cmd==='list'?'':cmd==='vol-list'?'virtufold-'+id+'.qcow2':'/foreign',{registry,storageCheck:()=>assert.fail('identity must be checked first')}),/Storage identity changed/);
});

test('network connectivity is explicit and stable IDs must be active before allocation',async t=>{
 const registry=await mkdtemp(path.join(tmpdir(),'virtufold-net-id-'));t.after(()=>rm(registry,{recursive:true,force:true}));
 const {persistentVMs}=await import('../scripts/persistent-vms.mjs');
 const iso=path.join(registry,'linux.iso'),media=Buffer.alloc(33000);media.write('CD001',32769);await writeFile(iso,media);
 const data={name:'lab',iso,cpu:1,ram:512,size:1};
 const calls=[];
 const vir=async(cmd,...args)=>{
  calls.push([cmd,...args]);
  if(cmd==='pool-info')return 'Capacity: 1099511627776\nAvailable: 1099511627776';
  if(cmd==='net-list')return args.includes('--uuid')?'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':'lab-net';
  if(cmd==='net-name')return 'lab-net';
  if(cmd==='vol-path')return '/pool/'+args[0];
  if(cmd==='define')assert.match(await (await import('node:fs/promises')).readFile(args[0],'utf8'),/network='lab-net'/);
  return '';
 };
 for(const choice of [{},{networkId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}]){
  await assert.rejects(persistentVMs('create',null,{...data,...choice},vir,{registry}),error=>error.outcome==='conflict');
  assert.equal(calls.some(([cmd])=>cmd==='vol-create-as'),false);
 }
 await persistentVMs('create',null,{...data,networkId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'},vir,{registry});
 assert.ok(calls.some(([cmd])=>cmd==='net-name'));
});

test('Linux settings expose observed resources and route stopped-only configuration/remount requests',async t=>{
 const registry=await mkdtemp(path.join(tmpdir(),'virtufold-settings-'));t.after(()=>rm(registry,{recursive:true,force:true}));
 const {persistentVMs}=await import('../scripts/persistent-vms.mjs');
 const id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',row={id,name:'owned',disk:'/pool/system.qcow2',iso:'/pool/installer.iso',phase:'ready'};
 await writeFile(path.join(registry,id+'.json'),JSON.stringify(row));
 let state='shut off';const calls=[];
 const vir=async command=>command==='pool-info'?'Capacity: 1099511627776\nAvailable: 1099511627776':command==='domname'?row.name:command==='domstate'?state:command==='dominfo'?'CPU(s):         4\nMax memory:     4194304 KiB':'';
 const options={registry,vmSettings:async data=>{calls.push(data);return {accepted:true};}};
 const [observed]=await persistentVMs('list',null,null,vir,options);assert.equal(observed.cpu,4);assert.equal(observed.ram,4096);assert.equal(observed.media,false);
 await persistentVMs('configure',id,{cpu:2,ram:2048},vir,options);
 await persistentVMs('mount',id,{},vir,options);
 assert.deepEqual(calls,[{cpu:2,ram:2048,id,action:'configure'},{id,action:'mount'}]);
 for(state of ['running','paused','unknown'])for(const action of ['configure','mount'])await assert.rejects(persistentVMs(action,id,{cpu:2,ram:2048},vir,options),error=>error.outcome==='conflict');
 assert.equal(calls.length,2);
 state='shut off';options.vmSettings=async()=>{throw Object.assign(Error('Host rejected settings'),{stderr:JSON.stringify({outcome:'conflict',error:'VM identity changed'})});};
 await assert.rejects(persistentVMs('configure',id,{cpu:2,ram:2048},vir,options),/Host rejected/);
});

test('Linux browser-console readiness requires its private VNC graphics, not another listener',async()=>{
 const {browserConsoleConfigured}=await import('../scripts/persistent-vms.mjs');
 assert.equal(browserConsoleConfigured("<graphics type='vnc'><listen type='none'/></graphics>"),true);
 for(const xml of ["<graphics type='spice'><listen type='none'/></graphics>","<graphics type='vnc' port='5900'><listen type='address'/></graphics>","<graphics type='vnc'><listen type='address'/></graphics><graphics type='spice'><listen type='none'/></graphics>"])assert.equal(browserConsoleConfigured(xml),false);
});

test('Linux console pointer detection accepts absolute tablets without depending on attribute order',async()=>{
 const {consolePointerConfigured}=await import('../scripts/persistent-vms.mjs');
 assert.equal(consolePointerConfigured("<input bus='usb' type='tablet'/>"),true);
 assert.equal(consolePointerConfigured('<input type="tablet" bus="virtio"/>'),true);
 assert.equal(consolePointerConfigured("<input type='mouse' bus='ps2'/>"),false);
});


test('missing libvirt resource measurements block start before host mutation',async t=>{
 const registry=await mkdtemp(path.join(tmpdir(),'virtufold-missing-usage-'));t.after(()=>rm(registry,{recursive:true,force:true}));
 const {persistentVMs}=await import('../scripts/persistent-vms.mjs');const id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 await writeFile(path.join(registry,id+'.json'),JSON.stringify({id,name:'owned',disk:'/pool/system.qcow2',phase:'ready'}));
 const calls=[];const vir=async command=>{calls.push(command);return command==='domname'?'owned':command==='domstate'?'shut off':'';};
 await assert.rejects(persistentVMs('start',id,{},vir,{registry}),/measurements are unavailable/);assert.equal(calls.includes('start'),false);
});
