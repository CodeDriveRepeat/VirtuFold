import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,mkdir,writeFile,readFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {recordPosixRuntime} from '../scripts/posix-runtime.mjs';

test('packaged firmware is readable by ordinary users without altering the source or accepting changed bytes',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-posix-runtime-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const source=path.join(root,'source'),target=path.join(root,'target');const files={};
 const names=['share/edk2-x86_64-code.fd','share/edk2-i386-vars.fd','share/virtufold-secure-code.fd','share/virtufold-secure-vars.json','licenses/EDK-II/LICENSE','sources/virtufold-edk2.patch'];
 for(const name of names){const file=path.join(source,name),bytes=Buffer.from(name);await mkdir(path.dirname(file),{recursive:true});await writeFile(file,bytes,{mode:0o600});files[name]={sha256:createHash('sha256').update(bytes).digest('hex')};}
 const secureBoot={model:'uefi-vars-x64',code:'share/virtufold-secure-code.fd',template:'share/virtufold-secure-vars.json',firmwareFixes:['virt-mm-snp-probe-guard']};
 await writeFile(path.join(source,'virtufold-runtime.json'),JSON.stringify({version:1,secureBoot,files,windows11InstallationVerified:true}));
 for(const name of ['qemu-system-x86_64','qemu-img','share/keymaps/en-us']){await mkdir(path.dirname(path.join(target,name)),{recursive:true});await writeFile(path.join(target,name),'fixture');}
 const manifest=await recordPosixRuntime(target,{platform:'darwin',arch:'arm64',firmware:source});assert.equal(manifest.windows11InstallationVerified,false);
 for(const name of names){assert.ok((await readFile(path.join(source,name))).equals(await readFile(path.join(target,name))));if(process.platform!=='win32'){assert.equal((await stat(path.join(target,name))).mode&0o777,0o644);assert.equal((await stat(path.join(source,name))).mode&0o777,0o600);}}
 await writeFile(path.join(source,names[0]),'changed');await assert.rejects(recordPosixRuntime(target,{platform:'darwin',firmware:source}),/digest mismatch/);
});
