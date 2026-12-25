import test from 'node:test';
import assert from 'node:assert/strict';
import {assertManagerReadiness} from '../scripts/application-health.mjs';
const origin='http://127.0.0.1:1422';
function requests({html='<html><script src="/assets/app.js"></script><link href="/assets/app.css"></html>',missing=false,inventory={capabilities:{schemaVersion:1},machines:[],accelerators:[{id:'tcg',available:true}]}}={}){
 const calls=[];return {calls,request:async(url,options)=>{calls.push(url);assert.equal(new URL(url).origin,origin);assert.equal(options.headers['X-VirtuFold-Key'],'owner');if(url===origin+'/')return new Response(html);if(url.includes('/assets/'))return new Response(missing?'missing':'asset',{status:missing?404:200});return Response.json(inventory);}};
}
test('activation readiness checks the frontend assets and host API before acknowledging',async()=>{
 const fixture=requests();assert.deepEqual(await assertManagerReadiness({origin,token:'owner',native:true,...fixture}),{ready:true});assert.deepEqual(fixture.calls,[origin+'/',origin+'/assets/app.js',origin+'/assets/app.css',origin+'/api/host/inventory']);
 for(const options of [{html:'<html>incomplete</html>'},{missing:true},{html:'<html><script src="/assets/../api/no.js"></script></html>'}])await assert.rejects(assertManagerReadiness({origin,token:'owner',native:true,...requests(options)}),/frontend|asset/);
});
test('unresolved or incompatible saved VM state prevents activation without running a guest',async()=>{
 const machine={id:'vm',name:'Saved',managed:true,state:'shut off',accelerator:'tcg'},base={capabilities:{schemaVersion:1},machines:[machine],accelerators:[{id:'tcg',available:true}]};
 for(const inventory of [{...base,accelerators:[]},{...base,machines:[{...machine,error:'Unknown ownership'}]},{...base,machines:[{...machine,state:'running'}]},{...base,machines:[{...machine,accelerator:'missing'}]},{...base,machines:[{...machine,hardware:{tpm:'tpm-crb'}}]},{...base,machines:[{...machine,guestProfile:'windows11',firmwareConfig:{codeSha256:'old'}}],guestRequirements:{windows11:{available:true,firmwareCodeSha256:'new'}}}])await assert.rejects(assertManagerReadiness({origin,token:'owner',native:true,...requests({inventory})}),/candidate|Existing/i);
 await assertManagerReadiness({origin,token:'owner',native:false,...requests({inventory:{capabilities:{schemaVersion:1},machines:[{state:'running',managed:false}]}})});
});


test('a real health child exits when its updater IPC parent disconnects',{timeout:10000},async t=>{
 const {spawn}=await import('node:child_process'),{once}=await import('node:events');
 const module=new URL('../scripts/application-health.mjs',import.meta.url).href;
 const child=spawn(process.execPath,['--input-type=module','-e',`import {watchHealthParent} from ${JSON.stringify(module)}; const timer=setInterval(()=>{},1000);watchHealthParent(()=>clearInterval(timer));process.send({ready:true});`],{stdio:['ignore','ignore','pipe','ipc']});
 t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill();});
 await once(child,'message');const exited=once(child,'exit');child.disconnect();assert.equal((await exited)[0],0);
});
