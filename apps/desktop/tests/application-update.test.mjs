import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,lstat,rm,chmod,copyFile,symlink,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {requiredFiles,createUpdateManifest,verifyUpdateBundle,fileDigest} from '../scripts/update-manifest.mjs';
import {applyApplicationUpdate,rollbackApplication,applicationStatus,installedApplication,checkApplicationHealth,updateStatus} from '../scripts/update-management.mjs';
const quiescent={assertQuiescent:async()=>{},withMaintenance:async(_home,operation)=>operation(),checkHealth:async()=>{}};
async function fixture(t){const root=await mkdtemp(path.join(tmpdir(),'virtufold-update-'));t.after(()=>rm(root,{recursive:true,force:true}));const home=path.join(root,'home');await mkdir(home);return {root,home};}
async function bundle(root,version,{realNode=false,serve}={}){
 await mkdir(root,{recursive:true});for(const name of requiredFiles(process.platform)){await mkdir(path.dirname(path.join(root,name)),{recursive:true});await writeFile(path.join(root,name),name+' '+version);}
 const node=path.join(root,process.platform==='win32'?'node.exe':'node');if(realNode)await copyFile(process.execPath,node);await chmod(node,0o755);
 if(serve)await writeFile(path.join(root,'scripts/serve.mjs'),serve);return createUpdateManifest(root,version);
}
test('local activation and rollback preserve previous versions, installed binaries and user VM data',async t=>{
 const {root,home}=await fixture(t),base=path.join(root,'installed'),candidate=path.join(root,'candidate');await bundle(base,'1.0.0');const next=await bundle(candidate,'1.1.0');
 const disk=path.join(home,'VMs','VirtuFold','guest','disk.qcow2');await mkdir(path.dirname(disk),{recursive:true});await writeFile(disk,'user disk and TPM data');const before=await fileDigest(disk),baseNode=await fileDigest(path.join(base,process.platform==='win32'?'node.exe':'node'));
 const phases=[];const result=await applyApplicationUpdate({base,candidate,expectedManifestSha256:next.sha256,home,...quiescent,checkpoint:async phase=>phases.push(phase)});
 assert.deepEqual(phases,['staging','prepared','activating','previous-saved','committed']);assert.equal(await installedApplication({base,home}),result.release);assert.equal((await updateStatus({base,home})).rollbackAvailable,true);
 assert.equal(await fileDigest(disk),before);assert.equal(await fileDigest(path.join(base,process.platform==='win32'?'node.exe':'node')),baseNode);
 await rollbackApplication({base,home,...quiescent});assert.equal(await installedApplication({base,home}),base);assert.equal(await fileDigest(disk),before);
});
test('failed health checks automatically restore the previous application',async t=>{
 const {root,home}=await fixture(t),base=path.join(root,'base'),first=path.join(root,'first'),bad=path.join(root,'bad');await bundle(base,'1.0.0');const a=await bundle(first,'1.1.0'),b=await bundle(bad,'1.2.0');
 const good=await applyApplicationUpdate({base,candidate:first,expectedManifestSha256:a.sha256,home,...quiescent});
 await assert.rejects(applyApplicationUpdate({base,candidate:bad,expectedManifestSha256:b.sha256,home,...quiescent,checkHealth:async()=>{throw Error('HTTP inventory failed');}}),/previous application restored/);
 assert.equal(await installedApplication({base,home}),good.release);assert.equal((await applicationStatus({base,home})).journal.phase,'rolled-back');
});
for(const phase of ['staging','prepared','activating','previous-saved'])test('interrupted '+phase+' returns to the last application before launch',async t=>{
 const {root,home}=await fixture(t),base=path.join(root,'base'),candidate=path.join(root,'candidate');await bundle(base,'1.0.0');const next=await bundle(candidate,'1.1.0');
 let partial;
 await assert.rejects(applyApplicationUpdate({base,candidate,expectedManifestSha256:next.sha256,home,...quiescent,checkpoint:async current=>{if(current===phase){if(phase==='staging'){const journal=JSON.parse(await readFile(path.join(home,'.virtufold/application/journal.json'),'utf8'));partial=path.join(home,'.virtufold/application/releases','.'+journal.id+'.staging');await mkdir(partial);await writeFile(path.join(partial,'partial-app-file'),'partial copy');}throw Error('Simulated interruption');}}}),/interruption/);
 assert.equal((await updateStatus({base,home})).pending,true);assert.equal(await installedApplication({base,home}),base);assert.equal((await applicationStatus({base,home})).journal.phase,'rolled-back');
 if(partial)await assert.rejects(lstat(partial),{code:'ENOENT'});
});
test('interruption while saving rollback metadata also restores the older rollback target',async t=>{
 const {root,home}=await fixture(t),base=path.join(root,'base'),first=path.join(root,'first'),next=path.join(root,'next');await bundle(base,'1.0.0');const a=await bundle(first,'1.1.0'),b=await bundle(next,'1.2.0');
 const good=await applyApplicationUpdate({base,candidate:first,expectedManifestSha256:a.sha256,home,...quiescent});
 await assert.rejects(applyApplicationUpdate({base,candidate:next,expectedManifestSha256:b.sha256,home,...quiescent,checkpoint:async phase=>{if(phase==='previous-saved')throw Error('Interrupted metadata commit');}}),/Interrupted/);
 assert.equal(await installedApplication({base,home}),good.release);assert.equal((await updateStatus({base,home})).previous,null);await rollbackApplication({base,home,...quiescent});assert.equal(await installedApplication({base,home}),base);
});
test('corrupt manifest/files, wrong platform, extra paths and running workers cannot activate',async t=>{
 const {root,home}=await fixture(t),base=path.join(root,'base'),candidate=path.join(root,'candidate');await bundle(base,'1.0.0');const next=await bundle(candidate,'1.1.0');
 await assert.rejects(applyApplicationUpdate({base,candidate,expectedManifestSha256:'0'.repeat(64),home,...quiescent}),/manifest SHA256/);
 await writeFile(path.join(candidate,'dist/index.html'),'corrupted');await assert.rejects(verifyUpdateBundle(candidate,next.sha256),/integrity mismatch/);
 const fixed=await bundle(candidate,'1.1.0');await assert.rejects(verifyUpdateBundle(candidate,fixed.sha256,{platform:process.platform==='win32'?'linux':'win32'}),/platform mismatch/);
 await writeFile(path.join(candidate,'unexpected.exe'),'not part of app');await assert.rejects(verifyUpdateBundle(candidate,fixed.sha256),/Unexpected application layout/);await rm(path.join(candidate,'unexpected.exe'));
 await assert.rejects(applyApplicationUpdate({base,candidate,expectedManifestSha256:fixed.sha256,home,...quiescent,assertQuiescent:async()=>{throw Error('Running worker');}}),/Running worker/);assert.equal(await installedApplication({base,home}),base);
});
test('low release-filesystem space is refused before copying and leaves base and VM data unchanged',async t=>{
 const {root,home}=await fixture(t),base=path.join(root,'base'),candidate=path.join(root,'candidate');await bundle(base,'1.0.0');const next=await bundle(candidate,'1.1.0');
 const disk=path.join(home,'VMs','VirtuFold','guest','disk.qcow2');await mkdir(path.dirname(disk),{recursive:true});await writeFile(disk,'existing guest disk');
 const diskHash=await fileDigest(disk),node=path.join(base,process.platform==='win32'?'node.exe':'node'),baseHash=await fileDigest(node);let checked=false;
 await assert.rejects(applyApplicationUpdate({base,candidate,expectedManifestSha256:next.sha256,home,...quiescent,spaceAvailable:async directory=>{checked=true;assert.equal(directory,path.join(home,'.virtufold/application/releases'));return 64n*1024n*1024n;},checkHealth:async()=>assert.fail('A low-space candidate must not launch')}),/64 MiB reserve/);
 assert.equal(checked,true);assert.equal(await fileDigest(node),baseHash);assert.equal(await fileDigest(disk),diskHash);assert.equal(await installedApplication({base,home}),base);await assert.rejects(lstat(path.join(home,'.virtufold/application/journal.json')),{code:'ENOENT'});
});
test('read-only application files are flushed through owner-writable staging then restored and verified',async t=>{
 const {root,home}=await fixture(t),base=path.join(root,'base'),candidate=path.join(root,'candidate');await bundle(base,'1.0.0');await bundle(candidate,'1.1.0');
 const license='dist/LICENSE',node=process.platform==='win32'?'node.exe':'node';await chmod(path.join(candidate,license),0o444);await chmod(path.join(candidate,node),0o555);
 const expectedLicenseMode=(await lstat(path.join(candidate,license))).mode&0o777,expectedNodeMode=(await lstat(path.join(candidate,node))).mode&0o777;
 const next=await createUpdateManifest(candidate,'1.1.0'),result=await applyApplicationUpdate({base,candidate,expectedManifestSha256:next.sha256,home,...quiescent});
 assert.equal((await lstat(path.join(result.release,license))).mode&0o777,expectedLicenseMode);assert.equal((await lstat(path.join(result.release,node))).mode&0o777,expectedNodeMode);await verifyUpdateBundle(result.release,next.sha256);
});
test('a newer OS package supersedes an old overlay instead of pinning its version',async t=>{
 const {root,home}=await fixture(t),base=path.join(root,'base'),candidate=path.join(root,'candidate');await bundle(base,'1.0.0');const next=await bundle(candidate,'1.1.0');await applyApplicationUpdate({base,candidate,expectedManifestSha256:next.sha256,home,...quiescent});
 await bundle(base,'2.0.0');assert.equal(await installedApplication({base,home}),base);assert.equal((await applicationStatus({base,home})).overlayApplicable,false);await assert.rejects(rollbackApplication({base,home,...quiescent}),/OS package changed/);
});
test('actual health child must acknowledge readiness; startup rejection fails health',async t=>{
 const {root}=await fixture(t),good=path.join(root,'good'),bad=path.join(root,'bad');await bundle(good,'1.1.0',{realNode:true,serve:"process.send({type:'virtufold-update-ready'});setInterval(()=>{},1000);"});await checkApplicationHealth(good,{timeoutMs:2000});
 await bundle(bad,'1.1.0',{realNode:true,serve:"process.stderr.write('fixture rejected');process.exit(2);"});await assert.rejects(checkApplicationHealth(bad,{timeoutMs:2000}),/failed startup/);
});
test('links fail validation; fixed Inno metadata is ignored only for installed-base checks',{skip:process.platform==='win32'},async t=>{
 const {root}=await fixture(t),base=path.join(root,'base');const manifest=await bundle(base,'1.0.0');await writeFile(path.join(base,'unins000.dat'),'installer registration');await assert.rejects(verifyUpdateBundle(base,manifest.sha256),/Unexpected application layout/);await verifyUpdateBundle(base,manifest.sha256,{installed:true});await rm(path.join(base,'unins000.dat'));
 await symlink('/tmp',path.join(base,'scripts/link'));await assert.rejects(verifyUpdateBundle(base,manifest.sha256),/regular files/);
});
test('packaging exports a complete local archive and its expected manifest digest',async t=>{
 const {root}=await fixture(t),source=path.join(root,'source'),unpacked=path.join(root,'unpacked'),archive=path.join(root,'application-update.tar.gz');const manifest=await bundle(source,'1.1.0');
 const exec=promisify(execFile);await exec(process.execPath,[fileURLToPath(new URL('../scripts/export-update.mjs',import.meta.url)),source,archive]);
 assert.equal((await readFile(archive+'.manifest-sha256','utf8')).trim(),manifest.sha256);await mkdir(unpacked);await exec(process.platform==='win32'?'tar.exe':'tar',['-xzf',archive,'-C',unpacked]);await verifyUpdateBundle(unpacked,manifest.sha256);
});
test('the installed launcher automatically returns to the retained base after a failed normal launch',async t=>{
 const {root,home}=await fixture(t),base=path.join(root,'base'),candidate=path.join(root,'candidate'),result=path.join(home,'base-launched.txt');
 const ready="if(process.argv.includes('--update-health')){process.send({type:'virtufold-update-ready'});setInterval(()=>{},1000);}else ";
 for(const [folder,version,normal] of [[base,'1.0.0',"{(await import('node:fs/promises')).writeFile(process.env.UPDATE_TEST_RESULT,process.env.VIRTUFOLD_INSTALLED_BASE);}"],[candidate,'1.1.0',"{process.exit(2);}"]]){
  await bundle(folder,version,{realNode:true});await cp(fileURLToPath(new URL('../scripts/',import.meta.url)),path.join(folder,'scripts'),{recursive:true});await writeFile(path.join(folder,'scripts/serve.mjs'),ready+normal);await createUpdateManifest(folder,version);
 }
 const expected=await fileDigest(path.join(candidate,'application-update.json'));
 await applyApplicationUpdate({base,candidate,expectedManifestSha256:expected,home,...quiescent,checkHealth:checkApplicationHealth});
 await promisify(execFile)(process.execPath,[path.join(base,'scripts/installed-launcher.mjs')],{env:{...process.env,CI:'true',HOME:home,USERPROFILE:home,UPDATE_TEST_RESULT:result},timeout:15000});
 assert.equal(path.resolve(await readFile(result,'utf8')),path.resolve(base));assert.equal(await installedApplication({base,home}),base);
});
for(const overlay of [false,true])test('interrupted native package files block launch without changing user data'+(overlay?' even with an applicable overlay':''),async t=>{
 const {root,home}=await fixture(t),base=path.join(root,'base'),candidate=path.join(root,'candidate');await bundle(base,'1.0.0');
 if(overlay){const next=await bundle(candidate,'1.1.0');await applyApplicationUpdate({base,candidate,expectedManifestSha256:next.sha256,home,...quiescent});}
 const before=await updateStatus({base,home}),data=path.join(home,'guest-data');await writeFile(data,'retain VM disks and TPM state');
 const original=await readFile(path.join(base,'scripts/serve.mjs'));await writeFile(path.join(base,'scripts/serve.mjs'),'mixed old and new package payload');
 await assert.rejects(installedApplication({base,home}),{code:'ERR_VIRTUFOLD_INSTALLED_BASE'});
 assert.equal(await readFile(data,'utf8'),'retain VM disks and TPM state');assert.deepEqual((await updateStatus({base,home})).active,before.active);
 await writeFile(path.join(base,'scripts/serve.mjs'),original);assert.ok(await installedApplication({base,home}));
});
test('a damaged native base reports repair instead of masking it as a missing managed rollback',async t=>{
 const {root,home}=await fixture(t),base=path.join(root,'base'),executed=path.join(home,'must-not-run');await bundle(base,'1.0.0',{realNode:true});
 await cp(fileURLToPath(new URL('../scripts/',import.meta.url)),path.join(base,'scripts'),{recursive:true});
 await writeFile(path.join(base,'scripts/serve.mjs'),"await (await import('node:fs/promises')).writeFile(process.env.UPDATE_TEST_RESULT,'unexpected launch');");await createUpdateManifest(base,'1.0.0');await rm(path.join(base,'dist/LICENSE'));
 await assert.rejects(promisify(execFile)(process.execPath,[path.join(base,'scripts/installed-launcher.mjs'),'--no-open'],{env:{...process.env,CI:'true',HOME:home,USERPROFILE:home,UPDATE_TEST_RESULT:executed},timeout:15000}),error=>{
  assert.match(error.stderr,/Repair or reinstall VirtuFold/);assert.doesNotMatch(error.stderr,/No active managed application update/);return true;
 });
 await assert.rejects(readFile(executed),{code:'ENOENT'});
});
