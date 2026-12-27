import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink,lstat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {Iac} from '../scripts/iac.mjs';
const owner='a'.repeat(64),origin='http://127.0.0.1:18412';
async function fixture(run){const root=await mkdtemp(path.join(tmpdir(),'vf-iac-'));await writeFile(path.join(root,'.virtufold-tofurc'),'mirror');await writeFile(path.join(root,'main.tf'),'resource');return {root,iac:new Iac({root,toolRoot:root,origin,ownerKey:owner,run})};}
async function finish(iac){while(iac.busy)await new Promise(resolve=>setTimeout(resolve,5));return (await iac.status('')).job;}
function planner(calls,options={}){return async(args,{append})=>{calls.push(args);append('log '+owner);if(args[0]==='plan'){await writeFile(args.find(arg=>arg.startsWith('-out=')).slice(5),'saved binary plan');return {code:options.empty?0:2,stdout:''};}return {code:0,stdout:args[0]==='show'?JSON.stringify({resource_changes:[{address:'virtufold_vm.lab',mode:'managed',change:{actions:options.empty?['no-op']:['delete','create'],before:{secret:'never expose'}}}],output_changes:{password:{actions:['update'],after:'secret'}}}):''};};}
test('saved plans, no mutation during preview, exact apply and consumed-plan protection',async()=>{
 const calls=[],{root,iac}=await fixture(planner(calls));try{
 await assert.rejects(iac.start('','apply'),/review/);await iac.start('','plan');let job=await finish(iac);assert.equal(job.status,'succeeded');assert(job.hasChanges);assert.equal(job.changes[0].actions.join(','),'delete,create');assert.equal(calls.some(args=>args[0]==='apply'),false);assert(!JSON.stringify(job).includes('never expose'));assert(!JSON.stringify(job).includes(owner));assert(!JSON.stringify(job).includes('"after"'));if(process.platform!=='win32')assert.equal((await lstat(path.join(root,'.virtufold-iac',job.id+'.plan'))).mode&0o777,0o600);
 await iac.start('','apply',job.id);assert.equal((await finish(iac)).status,'succeeded');assert(calls.at(-1).at(-1).endsWith(job.id+'.plan'));await assert.rejects(iac.start('','apply',job.id),/review/);
 await iac.start('','destroy-plan');job=await finish(iac);assert(calls.find(args=>args.includes('-destroy')));assert.equal(job.status,'succeeded');
 await writeFile(path.join(root,'main.tf'),'modified');await assert.rejects(iac.start('','apply',job.id),/changed/);assert.equal(iac.busy,false);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('concurrent commands refused, failed jobs retain recovery logs, restart marks interrupted',async()=>{
 let reject;const {root,iac}=await fixture(()=>new Promise((_,no)=>{reject=no}));try{
 await iac.start('','plan');await assert.rejects(iac.start('','plan'),/already running/);await iac.status('');assert.equal(iac.busy,true);reject(Error('provider failed '+owner));let job=await finish(iac);assert.equal(job.status,'failed');assert(!job.error.includes(owner));assert.equal(JSON.parse(await readFile(path.join(root,'.virtufold-iac',job.id+'.json'))).status,'failed');
 await writeFile(path.join(root,'.virtufold-iac/latest.json'),JSON.stringify({...job,status:'running'}));job=(await iac.status('')).job;assert.equal(job.status,'interrupted');await assert.rejects(iac.start('','apply',job.id),/review/);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('owner-only endpoint, path confinement, symlink and saved plan tampering rejected',async()=>{
 const calls=[],{root,iac}=await fixture(planner(calls));try{
 const req=Readable.from(['{}']);req.url='/api/iac/workspaces';req.method='POST';req.headers={origin,'x-virtufold-key':owner,'x-virtufold-token':'b'.repeat(64)};await assert.rejects(iac.handle(req),/owner/);
 await assert.rejects(iac.directory('../elsewhere'),/Invalid/);const name='network-only-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';await symlink(root,path.join(root,name),'junction');await assert.rejects(iac.directory(name),/ordinary/);await rm(path.join(root,name));await iac.start('','plan');const job=await finish(iac);await writeFile(path.join(root,'.virtufold-iac',job.id+'.plan'),'changed');await assert.rejects(iac.start('','apply',job.id),/Saved plan changed/);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('no-op plans report convergence and skip no-op resources',async()=>{
 const {root,iac}=await fixture(planner([],{empty:true}));try{await iac.start('','plan');const job=await finish(iac);assert.equal(job.status,'succeeded');assert.equal(job.hasChanges,false);assert.deepEqual(job.changes,[]);}finally{await rm(root,{recursive:true,force:true});}
});

test('in-flight progress survives manager interruption and redaction spans output chunks',async()=>{
 let release;const {root,iac}=await fixture(async(args,{append})=>{append(owner.slice(0,30));append(owner.slice(30));await new Promise(resolve=>release=resolve);throw Error('interrupted operation');});
 try{await iac.start('','plan');let record;for(let attempt=0;attempt<250;attempt++){record=JSON.parse(await readFile(path.join(root,'.virtufold-iac/latest.json')));if(record.log==='[redacted]')break;await new Promise(resolve=>setTimeout(resolve,20));}assert.equal(record.status,'running');assert.equal(record.log,'[redacted]');release();assert.equal((await finish(iac)).status,'failed');}finally{await rm(root,{recursive:true,force:true});}
});
