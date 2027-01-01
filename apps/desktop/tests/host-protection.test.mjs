import assert from 'node:assert/strict';
import test from 'node:test';
import {hostProtection} from '../scripts/host-protection.mjs';
test('host protection separates service evidence from unavailable providers',async()=>{
 const linux=await hostProtection('linux',async(_,args)=>args.includes('firewalld.service')?'LoadState=loaded\nActiveState=active\nSubState=running':'');
 assert.equal(linux[0].value,'active (running)');assert(linux.slice(1).every(r=>r.value==='Unknown'));
 const windows=await hostProtection('win32',async()=>'{"Windows Firewall Public":"False","Windows Firewall Private":"True"}');
 assert.deepEqual(windows.map(r=>r.value),['Unknown','Unknown','Enabled','Disabled']);
});
