import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {IsoChooser,readableIso} from '../scripts/iso-chooser.mjs';
test('ISO selection validates host media, preserves original bytes and remembers only usable paths',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-iso-choice-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const file=path.join(root,'installer.iso'),bytes=Buffer.alloc(65536);bytes.write('CD001',32769);await writeFile(file,bytes);
 const chooser=new IsoChooser({platform:'linux',env:{},exists:async()=>true});
 assert.equal((await chooser.snapshot()).browse.available,false);
 assert.equal((await chooser.remember(file)).file,file);assert.equal((await chooser.snapshot()).files.length,1);
 await assert.rejects(readableIso('relative.iso'),/absolute path/);await writeFile(path.join(root,'bad.iso'),'invalid');await assert.rejects(chooser.remember(path.join(root,'bad.iso')),/ISO 9660/);
 assert.equal((await chooser.snapshot()).files.length,1);
});
test('host dialog cancellation and concurrent requests do not replace a selection or start another dialog',async()=>{
 let finish;const hold=new Promise(resolve=>finish=resolve),calls=[];
 const chooser=new IsoChooser({platform:'win32',env:{SystemRoot:'C:/Windows'},exists:async()=>true,run:async(command,args,options)=>{calls.push({command,args,options});await hold;return {stdout:''};}});
 const pending=chooser.browse();await new Promise(resolve=>setImmediate(resolve));
 await assert.rejects(chooser.browse(),/already open/);finish();assert.deepEqual(await pending,{file:null});
 assert.equal(calls.length,1);assert.ok(calls[0].args.includes('-STA'));assert.equal(calls[0].options.windowsHide,true);assert.equal(calls[0].options.timeout,120000);
 assert.deepEqual((await chooser.snapshot()).files,[]);
});
