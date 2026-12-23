import {requireCapacity,libvirtMachines} from './host-capacity.mjs';
import { mkdtemp, copyFile, writeFile, rm, chmod, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
const owned = new Map();
const xml = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
export async function temporaryVMs(method, id, data, virsh, resources) {
 if (method === 'GET') return [...owned.values()];
 if (method === 'POST') {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('VM configuration must be an object');
  for (const key of ['kernel','initrd']) if (typeof data[key] !== 'string' || !path.isAbsolute(data[key]) || !(await stat(data[key])).isFile()) throw Error('Kernel and initrd must be absolute regular file paths');
  if (data.serialPort != null && (!Number.isInteger(data.serialPort) || data.serialPort < 1024 || data.serialPort > 65535)) throw Error('Serial port must be 1024–65535 on localhost');
  const network = (await resources('GET','network',null,virsh)).find(r=>r.id===data.network);
  const disk = (await resources('GET','disk',null,virsh)).find(r=>r.id===data.disk);
  if (!network || !disk) throw Error('Select owned network and disk');
  if ([...owned.values()].some(r=>r.disk===disk.id)) throw Error('Disk is already attached');
  await requireCapacity({storagePath:tmpdir(),machines:[]},{extraBytes:(await stat(data.kernel)).size+(await stat(data.initrd)).size});
  await requireCapacity({vir:virsh,machines:await libvirtMachines(virsh)},{cpu:1,ram:256});
  const id=randomUUID(), name=`virtufold-vm-${id}`, dir=await mkdtemp(path.join(tmpdir(),'virtufold-vm-')); await chmod(dir,0o755);
  try {
   await copyFile(data.kernel,path.join(dir,'kernel')); await copyFile(data.initrd,path.join(dir,'initrd'));
   await chmod(path.join(dir,'kernel'),0o644); await chmod(path.join(dir,'initrd'),0o644); await chmod(disk.dir,0o755);
   const definition=`<domain type="kvm"><name>${name}</name><uuid>${id}</uuid><memory unit="MiB">256</memory><vcpu>1</vcpu><os><type arch="x86_64">hvm</type><kernel>${xml(dir)}/kernel</kernel><initrd>${xml(dir)}/initrd</initrd><cmdline>console=ttyS0 panic=1</cmdline></os><devices><disk type="file" device="disk"><driver name="qemu" type="qcow2"/><source file="${xml(disk.file)}"/><target dev="vda" bus="virtio"/></disk><interface type="network"><source network="${xml(network.name)}"/><model type="virtio"/></interface>${data.serialPort == null ? '<serial type="pty"><target port="0"/></serial>' : `<serial type="tcp"><source mode="connect" host="127.0.0.1" service="${data.serialPort}"/><protocol type="raw"/><target port="0"/></serial>`}</devices></domain>`;
   await writeFile(path.join(dir,'vm.xml'),definition); await virsh('define',path.join(dir,'vm.xml'));
   const row={id,name,dir,network:network.id,disk:disk.id}; owned.set(id,row); return row;
  } catch(e) { await rm(dir,{recursive:true,force:true}); throw e; }
 }
 const row=owned.get(id); if(!row) throw Error('VM is not owned by this session');
 if(method==='DELETE') {
  const state=await virsh('domstate',id); if(state.trim()!=='shut off') await virsh('destroy',id);
  await virsh('undefine',id); await rm(row.dir,{recursive:true,force:true}); owned.delete(id); return {removed:id};
 }
 throw Error('Unsupported method');
}
