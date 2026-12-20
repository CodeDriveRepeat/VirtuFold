import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { temporaryVMs } from '../scripts/temporary-vms.mjs';
const forbiddenHost = () => assert.fail('Invalid input must not invoke libvirt');
test('temporary VMs reject malformed configuration and unowned deletion', async () => {
 for (const input of [null, [], 'bad']) await assert.rejects(temporaryVMs('POST', null, input, forbiddenHost), /configuration/);
 await assert.rejects(temporaryVMs('DELETE', 'foreign', {}, forbiddenHost), /not owned/);
 await assert.rejects(temporaryVMs('POST', null, { kernel: '../kernel' }, forbiddenHost), /absolute regular/);
});
test('temporary VMs require bounded serial port and owned attachments', async () => {
 const dir = await mkdtemp(path.join(tmpdir(), 'virtufold-unit-'));
 try {
  const file = path.join(dir, 'fixture'); await writeFile(file, 'unit fixture');
  const data = { kernel: file, initrd: file, network: 'foreign', disk: 'foreign' };
  for (const serialPort of [0, 1023, 65536, 1234.5, '4444']) {
   await assert.rejects(temporaryVMs('POST', null, {...data, serialPort}, forbiddenHost), /Serial port/);
  }
  await assert.rejects(temporaryVMs('POST', null, {...data, serialPort: 4444}, forbiddenHost, async()=>[]), /owned network and disk/);
 } finally { await rm(dir, {recursive:true, force:true}); }
});
