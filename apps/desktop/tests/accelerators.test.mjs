import test from 'node:test';
import assert from 'node:assert/strict';
import {candidates,probeAccelerators} from '../scripts/accelerators.mjs';
test('x86 guest hardware acceleration requires compatible host architecture',()=>{
 assert.deepEqual(candidates('darwin','arm64'),['tcg']);
 assert.deepEqual(candidates('win32','x64'),['whpx','tcg']);
});
test('compiled accelerator is unavailable if initialization fails, without substitution',async()=>{
 const rows=await probeAccelerators('fixture',[],{platform:'win32',arch:'x64',run:async()=>({stdout:'whpx tcg'}),initialize:async(bin,id)=>{if(id==='whpx')throw Error('Feature unavailable')}});
 assert.deepEqual(rows.map(x=>[x.id,x.available]),[['whpx',false],['tcg',true]]);
 assert.match(rows[0].reason,/Feature unavailable/);
});


test('WHPX success has an explanation and missing builds include enablement guidance',async()=>{
 const success=await probeAccelerators('fixture',[],{platform:'win32',arch:'x64',run:async()=>({stdout:'whpx tcg'}),initialize:async()=>{}});
 assert.match(success[0].reason,/initialized successfully/);
 const missing=await probeAccelerators('fixture',[],{platform:'win32',arch:'x64',run:async()=>({stdout:'tcg'}),initialize:async()=>{}});
 assert.match(missing[0].reason,/Windows Hypervisor Platform/);assert.match(missing[0].reason,/restart Windows/);
});
