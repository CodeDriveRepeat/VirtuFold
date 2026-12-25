import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,readdir,cp,link,symlink,lstat,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {createVmBackup,inspectVmBackup,restoreVmBackup} from '../scripts/vm-backups.mjs';
const id='12345678-1234-4321-8765-123456789abc';
async function fixture(t){
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-backup-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const source=path.join(root,'source');await mkdir(source);await writeFile(path.join(source,'state'),'original persistent state');
 const request={destination:path.join(root,'bundle'),backend:'direct-qemu',vmId:id,name:'BackupVM',metadata:{schema:1},files:[{path:'identity/state',source:path.join(source,'state')}]};
 return {root,source,request,target:path.join(root,'restored')};
}
test('portable backups survive source deletion and restore independent byte-identical state',async t=>{
 const {root,source,request,target}=await fixture(t);
 const created=await createVmBackup(request);assert.equal(created.version,1);assert.equal(created.vmId,id);assert.match(created.files[0].sha256,/^[a-f0-9]{64}$/);
 await rm(source,{recursive:true});await restoreVmBackup({bundle:request.destination,target,backend:'direct-qemu'});
 assert.equal(await readFile(path.join(target,'identity/state'),'utf8'),'original persistent state');
 await writeFile(path.join(target,'identity/state'),'changed guest');assert.equal(await readFile(path.join(root,'bundle/files/identity/state'),'utf8'),'original persistent state');
 await inspectVmBackup(request.destination);
 await assert.rejects(restoreVmBackup({bundle:request.destination,target}),/already exists/);
 await assert.rejects(createVmBackup(request));
});
for(const fault of ['corruption','missing','extra','traversal','duplicate','version','manifest-field','link','hardlink','directory-link'])test('rejects '+fault+' without publishing restore',async t=>{
 if(['link','directory-link'].includes(fault)&&process.platform==='win32'){t.skip('Creating symlinks requires host policy privileges');return;}
 const {root,request,target}=await fixture(t);await createVmBackup(request);const bundle=path.join(root,'broken');await cp(request.destination,bundle,{recursive:true});
 const file=path.join(bundle,'files/identity/state'),manifestFile=path.join(bundle,'manifest.json'),manifest=JSON.parse(await readFile(manifestFile,'utf8'));
 if(fault==='corruption')await writeFile(file,'same size corruption!!!');
 if(fault==='missing')await rm(file);
 if(fault==='extra')await writeFile(path.join(bundle,'unexpected'),'not declared');
 if(fault==='traversal')manifest.files[0].path='../outside';
 if(fault==='duplicate')manifest.files.push({...manifest.files[0],path:'IDENTITY/STATE'});
 if(fault==='version')manifest.version=2;
 if(fault==='manifest-field')manifest.unexpected=true;
 if(fault==='link'){await rm(file);await symlink(request.files[0].source,file);}
 if(fault==='hardlink'){await rm(file);await link(request.files[0].source,file);}
 if(fault==='directory-link'){await rm(path.join(bundle,'files/identity'),{recursive:true});await symlink(path.join(request.destination,'files/identity'),path.join(bundle,'files/identity'),'dir');}
 await writeFile(manifestFile,JSON.stringify(manifest));
 await assert.rejects(restoreVmBackup({bundle,target}));await assert.rejects(lstat(target),{code:'ENOENT'});
 await inspectVmBackup(request.destination);
});
test('space admission rejects backup and restore before copying',async t=>{
 const {request,target}=await fixture(t),space=async()=>({bavail:0n,bsize:4096n});let copies=0;
 await assert.rejects(createVmBackup({...request,space,copyFile:async()=>{copies++;}}),/Insufficient free space/);assert.equal(copies,0);
 await createVmBackup(request);await assert.rejects(restoreVmBackup({bundle:request.destination,target,space}),/Insufficient free space/);await assert.rejects(lstat(target),{code:'ENOENT'});
});
test('copy or backend-validation failures retain sources and never publish partial output',async t=>{
 const {root,request,target}=await fixture(t);
 await assert.rejects(createVmBackup({...request,copyFile:async(source,target)=>{await copyFile(source,target);throw Error('Interrupted copy');}}),/Interrupted copy/);
 await assert.rejects(lstat(request.destination),{code:'ENOENT'});assert.equal((await readdir(root)).some(name=>name.startsWith('.vm-backup-creating-')),false);
 await createVmBackup(request);await assert.rejects(restoreVmBackup({bundle:request.destination,target,validate:async()=>{throw Error('Unknown backend dependency');}}),/Unknown backend dependency/);
 await assert.rejects(lstat(target),{code:'ENOENT'});await inspectVmBackup(request.destination);
});
test('concurrent publication cannot replace another completed backup',async t=>{
 const {request}=await fixture(t);
 const results=await Promise.allSettled([createVmBackup(request),createVmBackup(request)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1);await inspectVmBackup(request.destination);
});
test('a terminated writer publishes nothing and its successor can safely retry',{skip:!['linux','win32'].includes(process.platform),timeout:15000},async t=>{
 const {request}=await fixture(t),module=new URL('../scripts/vm-backups.mjs',import.meta.url).href;
 const script=`import {createVmBackup} from ${JSON.stringify(module)};import {copyFile} from 'node:fs/promises';await createVmBackup({...${JSON.stringify(request)},copyFile:async(source,target)=>{await copyFile(source,target);process.stdout.write('copied\\n');await new Promise(()=>{});}});`;
 const child=spawn(process.execPath,['--input-type=module','-e',script],{stdio:['ignore','pipe','pipe']});let finished=false;t.after(()=>{if(!finished)child.kill();});
 const exited=once(child,'exit');await Promise.race([once(child.stdout,'data'),exited.then(()=>{throw Error('Writer exited before fixture interruption');})]);child.kill();await exited;finished=true;
 await assert.rejects(lstat(request.destination),{code:'ENOENT'});await createVmBackup(request);await inspectVmBackup(request.destination);
});
test('source hardlinks and portable-path collisions are rejected',async t=>{
 const {root,request}=await fixture(t);await link(request.files[0].source,path.join(root,'same-inode'));
 await assert.rejects(createVmBackup(request),/independent regular files/);await rm(path.join(root,'same-inode'));
 await assert.rejects(createVmBackup({...request,files:[...request.files,{...request.files[0],path:'IDENTITY/STATE'}]}),/Duplicate/);
});
test('special-file sources are rejected without reading them',{skip:process.platform==='win32'},async t=>{
 const {root,request}=await fixture(t),file=path.join(root,'special.socket'),server=createServer();server.listen(file);await once(server,'listening');
 try{await assert.rejects(createVmBackup({...request,files:[{path:'state',source:file}]}),/independent regular files/);await assert.rejects(lstat(request.destination),{code:'ENOENT'});}finally{await new Promise(resolve=>server.close(resolve));}
});
