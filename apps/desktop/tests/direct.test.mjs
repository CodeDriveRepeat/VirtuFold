import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import {syncBuiltinESMExports} from 'node:module';
import path from 'node:path';
import {mkdtemp, mkdir, writeFile, rm, rmdir, readFile} from 'node:fs/promises';

test('a surviving QEMU lock protects its disk and media after manager restart',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'veyra-profile-'));
 t.after(async()=>{t.mock.restoreAll();syncBuiltinESMExports();await rm(root,{recursive:true,force:true})});
 t.mock.method(os,'homedir',()=>root);
 syncBuiltinESMExports();
 const {direct}=await import('../scripts/direct.mjs');
 const id='12345678-1234-4321-8765-123456789abc';
 const dir=path.join(root,'VMs','Veyra',id);
 const lock=path.join(dir,'running.lock');
 await mkdir(lock,{recursive:true});
 await writeFile(path.join(dir,'machine.json'),JSON.stringify({id,media:true,network:'Offline'}));
 const disk=path.join(dir,'disk.qcow2');
 await writeFile(disk,'keep');
 for(const action of ['remove','eject','start'])await assert.rejects(direct(action,id),{code:'EEXIST'});
 assert.equal(await readFile(disk,'utf8'),'keep');
 await rmdir(lock);
 await direct('eject',id);
 assert.equal((await direct('list'))[0].media,false);
 await direct('remove',id);
 assert.deepEqual(await direct('list'),[]);
});
