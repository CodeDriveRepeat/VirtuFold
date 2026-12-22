import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {readStorage,resolveStorage,changeStorage,diskFile} from '../scripts/storage.mjs';
test('independent disks enforce single-VM attachment and removal ownership',async t=>{
 const home=await mkdtemp(path.join(tmpdir(),'virtufold-storage-'));t.after(()=>rm(home,{recursive:true,force:true}));
 const id='12345678-1234-4321-8765-123456789abc',name='virtufold-data-'+id+'.qcow2',disk={id,name,size:8};
 await writeFile(path.join(home,'storage.json'),JSON.stringify([disk]));await mkdir(path.join(home,'storage'));await writeFile(diskFile(home,id),'keep');
 const hardware={externalDisks:[id]};
 const machines=[{id:'one',state:'shut off',hardware}];
 assert.equal(resolveStorage(home,hardware,await readStorage(home),machines,'one')[id],diskFile(home,id));
 assert.throws(()=>resolveStorage(home,hardware,[disk],machines,'two'),/another VM/);
 await assert.rejects(changeStorage(home,'unused','remove-disk',{name},machines),/Detach/);
 assert.equal(await readFile(diskFile(home,id),'utf8'),'keep');
 await assert.rejects(changeStorage(home,'unused','remove-disk',{name:'foreign'},[]),/not owned/);
 await changeStorage(home,'unused','remove-disk',{name},[]);assert.deepEqual(await readStorage(home),[]);
});
