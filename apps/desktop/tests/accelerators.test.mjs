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
