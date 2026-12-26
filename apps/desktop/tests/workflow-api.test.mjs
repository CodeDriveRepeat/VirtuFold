import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {vmWorkflowApi} from '../scripts/vm-workflow-api.mjs';
const id='11111111-1111-4111-8111-111111111111',owner='owner-session',header='x-virtufold-token';
function request(url,{method='POST',token=owner,data={},raw}={}){return Object.assign(Readable.from([raw??JSON.stringify(data)]),{url,method,headers:{[header]:token}});}
async function fixture(t,overrides={}){const directory=await mkdtemp(path.join(tmpdir(),'vm-workflow-api-'));t.after(()=>rm(directory,{recursive:true,force:true}));const calls=[],checks=[],vm={id,name:'Ordinary',managed:true,state:'shut off'};const api=vmWorkflowApi({token:owner,header,directory,inventory:async()=>({machines:[vm]}),list:async()=>[vm],perform:async(...args)=>{calls.push(args);return {accepted:true,id};},assertOrdinary:async value=>checks.push(value),discover:async()=>({url:'https://cloud-images.ubuntu.com/dated.img',sha256:'a'.repeat(64)}),...overrides});return {api,calls,checks,directory};}
test('wrong owner token refuses mutation before ownership lookup, body parsing or runtime calls',async t=>{
 const {api,calls,checks}=await fixture(t);for(const url of [`/api/persistent-vms/${id}/clone`,`/api/persistent-vms/${id}/resize`,`/api/persistent-vms/${id}/export-disk`,'/api/backup-schedules',`/api/backup-schedules/${id}/remove`]){const response=await api.handle(request(url,{token:'wrong',raw:'not-json'}));assert.equal(response.status,403);}assert.deepEqual(calls,[]);assert.deepEqual(checks,[]);
});
test('correct token and whitelisted lifecycle arguments reach the runtime once with their target identity',async t=>{
 const {api,calls,checks}=await fixture(t);for(const [action,data] of [['clone',{name:'Clone',generalized:true}],['resize',{size:16}],['export-disk',{destination:'/owner/export',format:'qcow2'}]]){const response=await api.handle(request(`/api/persistent-vms/${id}/${action}`,{data}));assert.equal(response.status,200);assert.deepEqual(calls.at(-1),[action,id,data]);}assert.deepEqual(checks,[id,id,id]);assert.equal(calls.length,3);
});
test('unsupported methods and oversized requests never reach runtime mutation',async t=>{
 const {api,calls}=await fixture(t);for(const [url,method] of [[`/api/persistent-vms/${id}/clone`,'GET'],[`/api/persistent-vms/${id}/resize`,'PUT'],['/api/host/diagnostics','POST'],['/api/ubuntu-lts','DELETE'],['/api/backup-schedules','PUT']])assert.equal((await api.handle(request(url,{method}))).status,405);
 const large=await api.handle(request(`/api/persistent-vms/${id}/clone`,{raw:JSON.stringify({name:'x'.repeat(17000),generalized:true})}));assert.equal(large.status,413);assert.deepEqual(calls,[]);
});
test('malformed bodies, unexpected fields and malformed target identities are refused before perform',async t=>{
 const {api,calls,checks}=await fixture(t);for(const raw of ['[1,2]','null','{','{"size":16,"command":"unexpected"}'])await assert.rejects(api.handle(request(`/api/persistent-vms/${id}/resize`,{raw})));
 assert.equal((await api.handle(request('/api/persistent-vms/'+('-'.repeat(36))+'/resize',{data:{size:16}}))).status,400);assert.deepEqual(calls,[]);assert.equal(checks.length,4);
});
test('service ownership denial protects clone, resize, export and schedule creation without runtime calls',async t=>{
 let owners=0;const {api,calls,directory}=await fixture(t,{assertOrdinary:async()=>{owners++;throw Error('Manage this VM through its owning service resource.');}});
 for(const action of ['clone','resize','export-disk'])await assert.rejects(api.handle(request(`/api/persistent-vms/${id}/${action}`)),/owning service/);
 await assert.rejects(api.handle(request('/api/backup-schedules',{data:{vmId:id,intervalHours:24,retain:3}})),/owning service/);assert.equal(owners,4);assert.deepEqual(calls,[]);assert.deepEqual(await readdir(directory),[]);
});
test('backup schedules reject foreign, unknown and unresolved VM rows before writing configuration',async t=>{
 for(const rows of [[],[{id,managed:false,state:'shut off'}],[{id,managed:true,state:'unknown',error:'ownership unresolved'}]]){const {api,calls,directory}=await fixture(t,{list:async()=>rows});const result=await api.handle(request('/api/backup-schedules',{data:{vmId:id,intervalHours:24,retain:3}}));assert.equal(result.status,409);assert.deepEqual(calls,[]);assert.deepEqual(await readdir(directory),[]);}
});
test('libvirt denies unsupported workflow actions and discovery without invoking direct operations',async t=>{
 let discovers=0;const {api,calls,checks}=await fixture(t,{directBackend:false,discover:async()=>{discovers++;return {};}});for(const url of [`/api/persistent-vms/${id}/clone`,`/api/persistent-vms/${id}/resize`,`/api/persistent-vms/${id}/export-disk`,'/api/backup-schedules','/api/ubuntu-lts']){const method=url==='/api/ubuntu-lts'?'GET':'POST';assert.equal((await api.handle(request(url,{method}))).status,405);}assert.deepEqual(calls,[]);assert.deepEqual(checks,[]);assert.equal(discovers,0);
});
test('unavailable diagnostics return unverified authored guidance without claiming readiness or leaking backend errors',async t=>{
 const sensitive='private-host-path-and-secret-marker';const {api,calls}=await fixture(t,{inventory:async()=>{throw Error(sensitive);}});const result=await api.handle(request('/api/host/diagnostics?vm='+id,{method:'GET'}));assert.equal(result.status,200);assert.equal(result.body.checks.find(row=>row.id==='backend').status,'unverified');assert.equal(result.body.checks.some(row=>row.status==='ready'),false);assert.equal(JSON.stringify(result.body).includes(sensitive),false);assert.deepEqual(calls,[]);assert.equal((await api.handle(request('/api/host/diagnostics?vm=invalid',{method:'GET'}))).status,400);
});
test('read-only discovery returns the selected release and unrelated routes remain unhandled',async t=>{
 const {api,calls}=await fixture(t);const response=await api.handle(request('/api/ubuntu-lts',{method:'GET'}));assert.equal(response.status,200);assert.equal(response.body.sha256,'a'.repeat(64));assert.equal(await api.handle(request('/api/not-a-vm-workflow')),null);assert.deepEqual(calls,[]);
});

test('lifecycle retries can use the shared request replay identity without duplicating mutation',async t=>{
 const {requestReplay}=await import('../scripts/request-replay.mjs');const {api,calls}=await fixture(t,{replay:requestReplay()});const first=request(`/api/persistent-vms/${id}/clone`,{data:{name:'Copy',generalized:true}});first.headers[header.replace('-token','-request')]=id;const second=request(first.url,{data:{name:'Copy',generalized:true}});second.headers[header.replace('-token','-request')]=id;assert.deepEqual(await api.handle(first),await api.handle(second));assert.equal(calls.length,1);
});

test('absolute and normalized non-API request forms cannot bypass server owner admission',async t=>{const {api,calls}=await fixture(t);for(const url of ['http://127.0.0.1/api/backup-schedules','//example.test/api/host/diagnostics','/other/../api/backup-schedules'])assert.equal(await api.handle(request(url,{method:'GET',token:'wrong'})),null);assert.deepEqual(calls,[]);});
