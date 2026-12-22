import test from 'node:test';
import assert from 'node:assert/strict';
import { createResources } from '../scripts/resources.mjs';
import path from 'node:path';
function setup() {
 const calls = [], files = new Map();
 const resources = createResources({
  mkdtemp: async () => '/fake/owned', writeFile: async (p,s)=>files.set(p,s),
  rm: async (...args)=>calls.push(['rm',...args]), stat: async()=>({size: 196616}),
  exec: async (...args)=>{calls.push(['exec',...args]);return {stdout:JSON.stringify({'virtual-size':67108864})};},
 });
 return {resources,calls,files};
}
test('invalid kinds and unowned deletion never invoke host',async()=>{
 const {resources,calls}=setup();const host=()=>assert.fail('host must not be called');
 await assert.rejects(resources('POST','invalid',null,host),/Unknown/);
 await assert.rejects(resources('DELETE','disk','foreign',host),/not owned/);
 await assert.rejects(resources('PUT','disk',null,host),/Unsupported/);assert.deepEqual(calls,[]);
});
test('network lifecycle emits isolated XML and removes only owned resource',async()=>{
 const {resources,calls,files}=setup();let row;
 const host=async(command,...args)=>{calls.push([command,...args]); if(command==='net-dumpxml')return `<name>${row.name}</name>`;return '';};
 row=await resources('POST','network',null,host);
 const xml=files.get(path.join('/fake/owned','network.xml'));assert.match(xml,/<bridge/);assert.doesNotMatch(xml,/<(?:forward|ip|dhcp)\b/);
 assert.deepEqual(await resources('GET','network'),[row]);
 await resources('DELETE','network',row.id,host);assert.deepEqual(await resources('GET','network'),[]);
 assert.ok(calls.some(c=>c[0]==='net-destroy'&&c[1]===row.id));
});
test('network identity change and VM references block destruction',async()=>{
 const {resources,calls}=setup();const row=await resources('POST','network',null,async()=> '');
 await assert.rejects(resources('DELETE','network',row.id,async()=>'<name>foreign</name>'),/identity changed/);
 await assert.rejects(resources('DELETE','network',row.id,async(command)=>command==='net-dumpxml'?`<name>${row.name}</name>`:command==='list'?'vm':`<source network='${row.name}'/>`),/referenced/);
 assert.equal(calls.filter(c=>c[0]==='rm').length,0);assert.equal((await resources('GET','network')).length,1);
});
test('disk creation uses fixed size and reference blocks removal',async()=>{
 const {resources,calls}=setup();const row=await resources('POST','disk');
 assert.deepEqual(calls[0].slice(0,2),['exec','/usr/bin/qemu-img']);assert.equal(calls[0][2].at(-1),'64M');
 await assert.rejects(resources('DELETE','disk',row.id,async cmd=>cmd==='list'?'vm':row.file),/referenced/);
 await resources('DELETE','disk',row.id,async()=> '');assert.equal((await resources('GET','disk')).length,0);
});
test('creation failure cleans temporary directory and records no ownership',async()=>{
 const {resources,calls}=setup();await assert.rejects(resources('POST','network',null,async()=>{throw Error('denied')}),/denied/);
 assert.ok(calls.some(c=>c[0]==='rm'));assert.deepEqual(await resources('GET','network'),[]);
});
