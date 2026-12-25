import {requireCapacity,libvirtMachines} from './host-capacity.mjs';
import {libvirtSnapshots} from './libvirt-snapshots.mjs';
import {libvirtBackups} from './libvirt-backups.mjs';
import {acquireOwnedLock,releaseOwnedLock} from './owned-lock.mjs';
import {readImport,convertImport} from './vm-import.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {
  mkdir,
  open,
  readFile,
  readdir,
  writeFile,
  unlink,
  rename,
} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { spawn,execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import {contracts,requireOperation,operationError} from './capabilities.mjs';

const defaultRegistry = path.join(
  process.env.XDG_STATE_HOME || path.join(homedir(), ".local/state"),
  "virtufold",
  "machines",
);
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const encode = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll("'", "&apos;");
const lines = (s) => s.split("\n").filter(Boolean);
export function validate(config) {
  if(config.guestProfile && !contracts.libvirt.guestProfiles.includes(config.guestProfile))
    throw operationError('unsupported','This guest profile requires qualified firmware and TPM support. Only Linux BIOS guests are available.');
  const { name, iso, cpu, ram, size, port } = config;
  if (!/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(name) || typeof name !== "string")
    throw Error(
      "Use a VM name starting with a letter, followed by letters, digits, underscores or hyphens.",
    );
  if (typeof iso !== "string" || !path.isAbsolute(iso) || !/\.iso$/i.test(iso))
    throw Error("Enter the absolute path to an ISO file.");
  for (const [value, min, max, label] of [
    [cpu, 1, 16, "CPUs"],
    [ram, 512, 32768, "Memory"],
    [size, 1, 512, "Disk"],
    [port ?? 1024, 1024, 65535, "Serial port"],
  ]) {
    if (!Number.isInteger(value) || value < min || value > max)
      throw Error(label + " outside allowed range");
  }
}

export function browserConsoleConfigured(xml){
 return [...xml.matchAll(/<graphics\b[^>]*\btype=['"]vnc['"][^>]*>([\s\S]*?)<\/graphics>/g)].some(([,body])=>/<listen\b[^>]*\btype=['"]none['"]/.test(body));
}
export function consolePointerConfigured(xml){
 return /<input\b[^>]*\btype=['"]tablet['"]/.test(xml);
}

async function save(file, row) {
  const temp = file + '.tmp';
  await writeFile(temp, JSON.stringify(row), { mode: 0o600 });
  await rename(temp, file);
}
async function create(config, vir, registry, imported=null) {
  validate(config);
  const { name, iso, cpu, ram, size, port } = config;
  let bytes;
  if(!imported){
  const file = await open(iso, "r");
  try {
    const info = await file.stat();
    const signature = Buffer.alloc(5);
    await file.read(signature, 0, 5, 32769);
    if (!info.isFile() || signature.toString() !== "CD001")
      throw Error("Expected an ISO 9660 installer image.");
    bytes = info.size;
  } finally {
    await file.close();
  }
  }
  if (lines(await vir("list", "--all", "--name")).includes(name))
    throw Error("A VM already uses this name.");
  let network;
  if(config.networkId){
    if(!uuid.test(config.networkId) || !lines(await vir("net-list","--uuid")).includes(config.networkId))
      throw operationError('conflict','Choose an active network ID.');
    network=await vir('net-name',config.networkId);
  }else{
    // Existing CLI callers may still select a network by name; never default to NAT.
    network=config.network;
    if(typeof network!=="string" || !lines(await vir("net-list", "--name")).includes(network))
      throw operationError('conflict',"Choose an active network explicitly.");
  }
  await requireCapacity({vir,machines:await libvirtMachines(vir)},{cpu,ram,size,extraBytes:bytes??0});
  const id = randomUUID();
  const manifest = path.join(registry, id + ".json");
  const definition = path.join(registry, id + ".xml");
  const created = [];
  const row = { id, name, disk: null, iso: null, phase: 'creating', pendingVolume: null, ...(imported?{imported:true}:{}) };
  await writeFile(manifest, JSON.stringify(row), { flag: 'wx', mode: 0o600 });
  async function volume(ext, capacity, format) {
    const vol = "virtufold-" + id + ext;
    row.pendingVolume = vol;
    await save(manifest, row);
    await vir(
      "vol-create-as",
      "default",
      vol,
      capacity,
      "--format",
      format,
      "--allocation",
      "0",
    );
    created.push(vol);
    const file = await vir("vol-path", vol, "--pool", "default");
    row[ext === '.qcow2' ? 'disk' : 'iso'] = file;
    row.pendingVolume = null;
    await save(manifest, row);
    return file;
  }
  try {
    const disk = await volume(".qcow2", size + "GiB", "qcow2");
    let media=null;
    if(imported)await vir("vol-upload",created[0],imported.converted,"--pool","default");
    else{media=await volume(".iso",String(bytes),"raw");await vir("vol-upload",created[1],iso,"--pool","default");}
    const serial = port
      ? `<serial type='tcp'><source mode='connect' host='127.0.0.1' service='${port}'/><protocol type='raw'/></serial>`
      : "<serial type='pty'/>";
    const xml = `<domain type='kvm'>
      <name>${name}</name><uuid>${id}</uuid>
      <memory unit='MiB'>${ram}</memory><vcpu>${cpu}</vcpu>
      <os><type arch='x86_64' machine='q35'>hvm</type><boot dev='hd'/><boot dev='cdrom'/><bootmenu enable='yes' timeout='2000'/></os>
      <features><acpi/><apic/></features><cpu mode='host-passthrough'/>
      <devices>
        <disk type='file' device='disk'><driver name='qemu' type='qcow2'/><source file='${encode(disk)}'/><target dev='${imported?.controller==='ide'?'hda':imported?.controller==='sata'?'sdb':'vda'}' bus='${imported?.controller??'virtio'}'/></disk>
        ${media?`<disk type='file' device='cdrom'><driver name='qemu' type='raw'/><source file='${encode(media)}'/><target dev='sda' bus='sata'/><readonly/></disk>`:''}
        <interface type='network'><source network='${encode(network)}'/><model type='virtio'/></interface>
        <graphics type='vnc'><listen type='none'/></graphics><video><model type='vga'/></video><input type='tablet' bus='usb'/>
        ${serial}
      </devices></domain>`;

    await writeFile(definition, xml, { flag: "wx" });
    await save(manifest, row);
    await vir("define", definition, "--validate");
    row.phase = 'ready';
    await save(manifest, row);
    return row;
  } catch (error) {
    if (lines(await vir("list", "--all", "--uuid")).includes(id)) throw error;
    for (const vol of created.reverse())
      await vir("vol-delete", vol, "--pool", "default");
    await unlink(manifest).catch(() => {});
    throw error;
  } finally {
    await unlink(definition).catch(() => {});
  }
}

async function persistentOperation(action, id, data, vir, options = {}) {
  requireOperation(contracts.libvirt,"vm",action);
  const registry = options.registry || defaultRegistry;
  const storageCheck = options.storageCheck || (async (paths, owner, allowOwnerSnapshots=false) => promisify(execFile)(
    '/usr/bin/python3', [fileURLToPath(new URL('./host.py', import.meta.url)), 'storage-check', JSON.stringify({paths,owner,allowOwnerSnapshots})], {timeout:30000}));
  const vmSettings = options.vmSettings || (async data => JSON.parse((await promisify(execFile)(
    '/usr/bin/python3', [fileURLToPath(new URL('./host.py', import.meta.url)), 'vm-settings', JSON.stringify(data)], {timeout:30000})).stdout));
  await mkdir(registry, { recursive: true, mode: 0o700 });
  if(action==='backup-create'||action==='backup-restore')return libvirtBackups(action,id,data,vir,{...options,registry,storageCheck});
  if (action === "create") return create(data, vir, registry);
  if(action==='import'){
    const candidate=await readImport(data,'/usr/bin/qemu-img');
    if(candidate.guestProfile!=='linux-bios')throw operationError('unsupported','The libvirt import backend currently supports BIOS guests; select VirtuFold (QEMU) for UEFI disk imports.');
    if(candidate.controller==='ide')throw operationError('unsupported','The libvirt Q35 profile requires SATA or VirtIO. Use VirtuFold (QEMU) for IDE imports.');
    validate({...data,...candidate,iso:'/unused.iso'});
    await requireCapacity({vir,machines:await libvirtMachines(vir)},{cpu:candidate.cpu,ram:candidate.ram,size:candidate.size});
    await requireCapacity({storagePath:tmpdir(),machines:[]},{size:candidate.size});
    const directory=await mkdtemp(path.join(tmpdir(),'virtufold-import-'));
    try{
      const converted=path.join(directory,'disk.qcow2');await convertImport(candidate,converted,'/usr/bin/qemu-img');
      return await create({...data,...candidate,iso:path.join(directory,'unused.iso')},vir,registry,{...candidate,converted});
    }finally{await rm(directory,{recursive:true,force:true});}
  }
  async function inspect(key) {
    if (!uuid.test(key)) throw Error("Invalid VM ID");
    const row = JSON.parse(
      await readFile(path.join(registry, key + ".json"), "utf8"),
    );
    if (row.phase && row.phase !== 'ready') throw operationError('conflict','Interrupted operation requires recovery');
    if (row.id !== key || (await vir("domname", key)) !== row.name)
      throw operationError("conflict","VM identity changed");
    const devices = await vir("domblklist", key, "--inactive");
    const info = await vir('dominfo', key);
    const cpu = info.match(/^CPU\(s\):\s+(\d+)/m);
    const ram = info.match(/^Max memory:\s+(\d+) KiB/m);
    const xml = await vir('dumpxml',key);
    return {
      ...row,
      ...(cpu && ram ? {cpu:Number(cpu[1]),ram:Number(ram[1])/1024} : {}),
      state: await vir("domstate", key),
      remoteConsoleAvailable: browserConsoleConfigured(xml),
      consolePointerConfigured: consolePointerConfigured(xml),
      media: Boolean(row.iso) && devices.includes(row.iso),
    };
  }
  if (action === "list") {
    const files = (await readdir(registry)).filter((f) => f.endsWith(".json"));
    return Promise.all(files.map(async f => {
      const key = f.slice(0, -5);
      try { return await inspect(key); }
      catch (error) {
        let recoverableRemoval = false;
        try {
          const record = JSON.parse(await readFile(path.join(registry,f),'utf8'));
          recoverableRemoval = uuid.test(key) && record.id === key && typeof record.name === 'string' &&
            record.phase === 'removing' && !record.pendingVolume && typeof record.disk === 'string' && typeof record.iso === 'string';
        } catch { /* Corrupt records remain read-only. */ }
        return { id: key, name: key, state: 'unknown', media: false, disk: '', error: error.message, recoverableRemoval };
      }
    }));
  }
  if (action === 'remove') {
    if (!uuid.test(id)) throw Error('Invalid VM ID');
    const manifest = path.join(registry, id + '.json');
    const row = JSON.parse(await readFile(manifest, 'utf8'));
    if (row.id !== id || typeof row.name !== 'string') throw operationError('conflict','VM identity changed');
    if (row.pendingVolume) throw operationError('conflict','Creation interrupted during volume allocation; manual identity reconciliation required');
    const exists = lines(await vir('list', '--all', '--uuid')).includes(id);
    if (exists) {
      if (await vir('domname', id) !== row.name) throw operationError('conflict','VM identity changed');
      if (await vir('domstate', id) !== 'shut off') throw operationError('conflict','Shut down the VM first.');
    } else if (!['creating','removing'].includes(row.phase)) throw operationError('conflict','VM missing without removal journal');
    const available = lines(await vir('vol-list', '--pool', 'default')).map(line=>line.trim().split(/\s+/)[0]);
    if (row.phase !== 'removing' && row.phase !== 'creating' && [row.disk,...(row.imported?[]:[row.iso])].some((file,i) => !file || !available.includes('virtufold-'+id+['.qcow2','.iso'][i]))) throw operationError('conflict','Storage missing without removal journal');
    const volumes = [['.qcow2',row.disk],['.iso',row.iso]].filter(([ext,file]) => {
      if (!file && available.includes('virtufold-'+id+ext)) throw operationError('conflict','Storage identity unavailable');
      return file && available.includes('virtufold-'+id+ext);
    });
    for (const [ext,file] of volumes) {
      if (await vir('vol-path','virtufold-'+id+ext,'--pool','default') !== file) throw operationError('conflict','Storage identity changed');
    }
    await storageCheck(volumes.map(([,file])=>file), id);
    row.phase = 'removing'; await save(manifest,row);
    if (exists) await vir('undefine',id);
    for (const [ext,file] of volumes) {
      if (await vir('vol-path','virtufold-'+id+ext,'--pool','default') !== file) throw operationError('conflict','Storage identity changed');
      await storageCheck([file],id);
      await vir('vol-delete','virtufold-'+id+ext,'--pool','default');
    }
    await unlink(manifest);
    return {accepted:true};
  }
  const row = await inspect(id);
  if(action==='snapshots'||action.startsWith('snapshot-'))return libvirtSnapshots(action,row,data,vir,storageCheck);
  if (['configure','mount','configure-console'].includes(action)) {
    if (row.state !== 'shut off') throw operationError('conflict', 'Shut down the VM first.');
    if(action==='configure')await requireCapacity({vir,machines:await libvirtMachines(vir)},{cpu:data.cpu,ram:data.ram});
    return vmSettings({...data,id,action});
  }
  if (action === "console") {
    const viewer = spawn(
      "/usr/bin/virt-viewer",
      ["--connect", "qemu:///system", id],
      { stdio: "ignore", detached: true },
    );
    await new Promise((resolve, reject) =>
      viewer.once("error", reject).once("spawn", resolve),
    );
    viewer.unref();
  } else if (["start", "shutdown", "reboot"].includes(action)) {
    if(action==='start'){if(!Number.isSafeInteger(row.cpu)||row.cpu<1||!Number.isSafeInteger(row.ram)||row.ram<1)throw operationError('conflict','VM CPU and memory measurements are unavailable. Refresh inventory before starting.');await requireCapacity({vir,machines:await libvirtMachines(vir)},{cpu:row.cpu,ram:row.ram});}
    await vir(action, id);
  } else {
    if (row.state !== "shut off") throw operationError("conflict","Shut down the VM first.");
    if (action === "eject")
      await vir("change-media", id, "sda", "--eject", "--config");
    else throw Error("Unsupported action");
  }
  return { accepted: true };
}

export async function persistentVMs(action,id,data,vir,options={}){
 const registry=options.registry||defaultRegistry;
 if(action==='list'||action==='snapshots')return persistentOperation(action,id,data,vir,options);
 await mkdir(registry,{recursive:true,mode:0o700});
 const lock=path.join(registry,'.operations.lock'),lease=await acquireOwnedLock(lock);
 try{return await persistentOperation(action,id,data,vir,options);}finally{await releaseOwnedLock(lock,lease.token);}
}
