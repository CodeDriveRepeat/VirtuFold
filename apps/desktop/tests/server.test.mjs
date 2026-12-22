import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';

// Dedicated port and fresh process: tests never call a real host mutation.
test('Linux HTTP boundary rejects unauthorized mutations and serves the built UI', { timeout: 15000,skip:process.platform!=='linux'?'Requires Linux libvirt routes and same-user socket authorization':false }, async () => {
 const child = spawn(process.execPath, ['scripts/serve.mjs', '--no-open'], { env: { ...process.env, VIRTUFOLD_PORT: '1439' }, stdio: ['ignore', 'pipe', 'pipe'] });
 try {
  await Promise.race([once(child.stdout, 'data'), once(child, 'exit').then(() => { throw new Error('Server exited before startup'); })]);
  const base = 'http://127.0.0.1:1439';
  const ui = await fetch(base); assert.equal(ui.status, 200); assert.match(await ui.text(), /VirtuFold/);
  const session = await fetch(base + '/api/session').then(r => r.json()); assert.match(session.token, /^[a-f0-9]{64}$/);
  for (const endpoint of ['/api/session', '/api/resources/network']) {
   assert.equal((await fetch(base + endpoint, { headers: { Origin: 'https://example.org' } })).status, 403);
   assert.equal((await fetch(base + endpoint, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  }
  for (const endpoint of ['/api/resources/network', '/api/resources/disk', '/api/vms/00000000-0000-0000-0000-000000000000/start']) {
   assert.equal((await fetch(base + endpoint, { method: 'POST' })).status, 403);
   assert.equal((await fetch(base + endpoint, { method: 'POST', headers: { 'X-VirtuFold-Token': 'wrong' } })).status, 403);
  }
  const rejectedHost = await new Promise((resolve, reject) => {
   const req = http.get(base + '/api/session', { headers: { Host: 'attacker.example' } }, res => { res.resume(); resolve(res.statusCode); }); req.on('error', reject);
  }); assert.equal(rejectedHost, 403);
  assert.equal((await fetch(base + '/api/resources/network', { method: 'PUT', headers:{Origin:base} })).status, 405);
  assert.equal((await fetch(base + '/api/unknown')).status, 404);
  for (const kind of ['network', 'disk']) {
   assert.deepEqual(await fetch(base + '/api/resources/' + kind).then(r => r.json()), []);
   const deletion = await fetch(base + '/api/resources/' + kind + '/00000000-0000-0000-0000-000000000000', { method: 'DELETE', headers: { 'X-VirtuFold-Token': session.token, Origin: base } });
   assert.equal(deletion.status, 500); assert.match((await deletion.json()).error, /not owned/);
  }
 } finally { child.kill(); await once(child, 'exit'); }
});
