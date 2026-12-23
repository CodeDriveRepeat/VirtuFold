import {requireCapacity} from './host-capacity.mjs';
import { mkdtemp, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
// Temporary resources only; ownership is scoped to this service process.

export function validateKind(kind) { if (!['network', 'disk'].includes(kind)) throw new Error('Unknown resource type'); }
export function createResources(deps = {}) {
 const { mkdtemp: makeTemp = mkdtemp, writeFile: write = writeFile, rm: remove = rm, stat: getStat = stat, exec: run = exec } = deps;
 const owned = new Map();
 return async function resources(method, kind, id, virsh) {
 validateKind(kind);
 if (method === 'GET') return [...owned.values()].filter(r => r.kind === kind);
 if (method === 'POST') {
  if(kind==='disk')await requireCapacity({storagePath:tmpdir(),machines:[]},{extraBytes:64*1024**2});
  const id = randomUUID(), name = `virtufold-test-${id}`, dir = await makeTemp(path.join(tmpdir(), 'virtufold-resource-'));
  try {
   let resource;
   if (kind === 'network') {
    const xml = path.join(dir, 'network.xml');
    // No forward, IP or DHCP: an isolated L2 network with no host gateway.
    await write(xml, `<network><name>${name}</name><uuid>${id}</uuid><bridge stp="on" delay="0"/></network>`);
    await virsh('net-create', xml);
    resource = { id, kind, name, detail: 'Active isolated L2 network · no DHCP or gateway', dir };
   } else {
    const file = path.join(dir, `${name}.qcow2`);
    await run('/usr/bin/qemu-img', ['create', '-f', 'qcow2', file, '64M'], { timeout: 15000 });
    const info = JSON.parse((await run('/usr/bin/qemu-img', ['info', '--output=json', file])).stdout);
    resource = { id, kind, name, detail: `QCOW2 · ${info['virtual-size']} bytes virtual · ${(await getStat(file)).size} bytes file`, file, dir };
   }
   owned.set(id, resource); return resource;
  } catch (error) { await remove(dir, { recursive: true, force: true }); throw error; }
 }
 if (method === 'DELETE') {
  const resource = owned.get(id);
  if (!resource || resource.kind !== kind) throw new Error('Resource is not owned by this service session');
  if (kind === 'network') {
   const xml = await virsh('net-dumpxml', id);
   if (!xml.includes(`<name>${resource.name}</name>`)) throw new Error('Network identity changed');
   const domains = (await virsh('list', '--all', '--uuid')).split('\n').filter(Boolean);
   for (const domain of domains) {
    const xml = await virsh('dumpxml', domain);
    if (xml.includes(resource.name)) throw new Error('Network is referenced by a VM; detach it first');
   }
   await virsh('net-destroy', id);
  } else {
   const domains = (await virsh('list', '--all', '--uuid')).split('\n').filter(Boolean);
   for (const domain of domains) {
    if ((await virsh('dumpxml', domain)).includes(resource.file)) throw new Error('Disk is referenced by a VM; detach it first');
   }
  }
  await remove(resource.dir, { recursive: true, force: true }); owned.delete(id); return { removed: id };
 }
 throw new Error('Unsupported resource operation');
}

}
export const resources = createResources();
