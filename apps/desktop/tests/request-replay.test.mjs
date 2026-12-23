import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {requestReplay} from '../scripts/request-replay.mjs';

test('simultaneous and completed requests share one mutation and identity',async()=>{
 const replay=requestReplay(),key=randomUUID();let calls=0,release;
 const first=replay(key,'/create','{}',async()=>{calls++;await new Promise(r=>release=r);return {id:'one'};});
 const second=replay(key,'/create','{}',()=>{throw Error('Duplicate mutation');});
 await Promise.resolve();release();
 assert.equal(first,second);assert.deepEqual(await first,{id:'one'});
 assert.deepEqual(await replay(key,'/create','{}',()=>{throw Error('Duplicate mutation');}),{id:'one'});assert.equal(calls,1);
 assert.throws(()=>replay(key,'/create','{"other":true}',()=>{}),/different operation/);
 assert.throws(()=>replay(key,'/remove','{}',()=>{}),/different operation/);
});
test('failures remain failures and pending operations cannot be evicted',async()=>{
 let clock=0,calls=0;const replay=requestReplay({limit:1,retention:10,now:()=>clock}),key=randomUUID();let release;
 const pending=replay(key,'/create','{}',async()=>{calls++;await new Promise(r=>release=r);throw Error('Disk failed');});
 await Promise.resolve();clock=100;
 assert.throws(()=>replay(randomUUID(),'/create','{}',()=>{}),/Too many/);
 release();await assert.rejects(pending,/Disk failed/);
 await assert.rejects(replay(key,'/create','{}',()=>{}),/Disk failed/);assert.equal(calls,1);
 clock=111;assert.equal(await replay(randomUUID(),'/create','{}',()=>42),42);
});
test('legacy calls execute normally and malformed identities never execute',async()=>{
 const replay=requestReplay();assert.equal(await replay(undefined,'/create','{}',()=>7),7);
 assert.throws(()=>replay('invalid','/create','{}',()=>assert.fail()),/Invalid request/);
});
