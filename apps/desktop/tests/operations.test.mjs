import test from 'node:test';
import assert from 'node:assert/strict';
import {operationQueue,vmKeys} from '../scripts/operations.mjs';

test('ISO imports do not block power operations; shared resources and each guest remain serialized',async()=>{
 const run=operationQueue(),events=[];
 let release;
 const importing=run(async()=>{events.push('import');await new Promise(r=>release=r)},...vmKeys('create'));
 await run(()=>events.push('shutdown-b'),...vmKeys('shutdown','b'));
 const removal=run(()=>events.push('remove-a'),...vmKeys('remove','a'));
 const start=run(()=>events.push('start-a'),...vmKeys('start','a'));
 const resource=run(()=>events.push('disk'));
 await run(()=>events.push('start-c'),...vmKeys('start','c'));
 assert.deepEqual(events,['import','shutdown-b','start-c']);
 release();await Promise.all([importing,removal,start,resource]);
 assert.ok(events.indexOf('remove-a')<events.indexOf('start-a'));
 assert.ok(events.indexOf('remove-a')<events.indexOf('disk'));
 await assert.rejects(run(()=>{throw Error('failed')},'resources','vm:a'));
 await run(()=>events.push('recovered'),'resources','vm:a');
 assert.equal(events.at(-1),'recovered');
});

test('disk attachment and deletion cannot both succeed in either request order',async()=>{
 for(const attachFirst of [true,false]){
  const run=operationQueue();let exists=true,attached=false;
  const attach=()=>run(()=>{
   if(!exists)throw Error('Disk is missing');
   attached=true;
  },'resources','vm:a');
  const remove=()=>run(()=>{
   if(attached)throw Error('Disk is in use');
   exists=false;
  },'resources');
  const results=await Promise.allSettled(attachFirst?[attach(),remove()]:[remove(),attach()]);
  assert.deepEqual(results.map(row=>row.status),['fulfilled','rejected']);
 }
});
