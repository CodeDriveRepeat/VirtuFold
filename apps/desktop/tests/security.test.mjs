import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {ownsSocket,localPeer} from '../scripts/local-peer.mjs';

// Synthetic Linux socket records only: no impersonation or alternate-user processes.
const record=(local='0100007F:C350',remote='0100007F:05A4',state='01',uid='1000')=>
 `0: ${local} ${remote} ${state} 00000000:00000000 00:00000000 00000000 ${uid} 0 12345`;
test('peer ownership requires established client-side loopback socket and exact UID',()=>{
 assert.equal(ownsSocket(record(),50000,1444,1000),true);
 for(const table of [record(undefined,undefined,undefined,'1001'),record(undefined,undefined,'0A'),record('0100007F:05A4','0100007F:C350'),record('0200007F:C350'),record(undefined,'0100007F:05A5'),'','malformed'])
  assert.equal(ownsSocket(table,50000,1444,1000),false);
});
test('peer validation rejects nonloopback and incomplete sockets',async()=>{
 for(const socket of [{remoteAddress:'192.0.2.1',remotePort:50000,localPort:1444},{remoteAddress:'127.0.0.1'},{remoteAddress:'::1',remotePort:50000,localPort:1444}])assert.equal(await localPeer(socket),false);
});
test('Linux HTTP defensive headers and same-user authorization reject invalid inputs', {timeout:15000,skip:process.platform!=='linux'?'Requires Linux /proc socket ownership; native launch-key boundary is tested separately':false}, async()=>{
 const base='http://127.0.0.1:1444';
 const child=spawn(process.execPath,['scripts/serve.mjs','--no-open'],{env:{...process.env,VIRTUFOLD_PORT:'1444'},stdio:['ignore','pipe','pipe']});
 try {
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Server did not start')})]);
  const ui=await fetch(base);assert.equal(ui.status,200);assert.equal(ui.headers.get('x-frame-options'),'DENY');assert.match(ui.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.match(ui.headers.get('content-security-policy'),/object-src 'none'/);assert.equal(ui.headers.get('cross-origin-resource-policy'),'same-origin');
  const session=await fetch(base+'/api/session');assert.equal(session.status,200);const {token}=await session.json();assert.match(token,/^[a-f0-9]{64}$/);
  for(const headers of [{Origin:'https://example.invalid'},{'Sec-Fetch-Site':'cross-site'},{'Sec-Fetch-Site':'same-site'},{'Sec-Fetch-Site':'none'}])assert.equal((await fetch(base+'/api/session',{headers})).status,403);
  for(const route of ['/api/host/disk','/api/resources/network','/api/persistent-vms','/api/temporary-vms','/api/backups/verify','/api/backups/restore','/api/persistent-vms/00000000-0000-0000-0000-000000000000/backup-create']) {
   for(const headers of [{Origin:base},{Origin:base,'X-VirtuFold-Token':'incorrect'},{'X-VirtuFold-Token':token}])
    assert.equal((await fetch(base+route,{method:'POST',headers})).status,403);
  }
  // Validate a path-boundary rejection; no outside file is opened or requested by name.
  assert.equal((await fetch(base+'/%2e%2e%2fnot-a-file')).status,403);
  const denied=await fetch(base+'/api/resources/disk/00000000-0000-0000-0000-000000000000',{method:'DELETE',headers:{Origin:base,'X-VirtuFold-Token':token}});
  assert.equal(denied.status,500);assert.match((await denied.json()).error,/not owned/);
 } finally {child.kill();await once(child,'exit');}
});
