import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {recordPosixRuntime} from '../scripts/posix-runtime.mjs';
test('POSIX metadata never transfers Windows guest qualification',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'vf-posix-manifest-'));t.after(()=>rm(dir,{recursive:true,force:true}));await mkdir(path.join(dir,'share/keymaps'),{recursive:true});
 for(const name of ['qemu-system-x86_64','qemu-img','share/keymaps/en-us'])await writeFile(path.join(dir,name),'fixture');
 const manifest=await recordPosixRuntime(dir,{platform:'linux',arch:'x64'});assert.equal(manifest.windows11InstallationVerified,false);assert.equal(manifest.platform,'linux');assert.equal(manifest.windows11Acceptance,undefined);
 await assert.rejects(recordPosixRuntime(dir,{platform:'win32'}),/POSIX runtime/);
});
