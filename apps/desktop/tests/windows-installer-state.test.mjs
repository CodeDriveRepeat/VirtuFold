import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,readdir,rm,lstat,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {prepareInstallerState,recoverInstallerState,commitInstallerState,installerState,assertInstallerLaunchAllowed,rollbackCommittedInstallerState} from '../scripts/windows-installer-state.mjs';
async function fixture(t){const root=await mkdtemp(path.join(tmpdir(),'virtufold-install-state-'));t.after(()=>rm(root,{recursive:true,force:true}));const appRoot=path.join(root,'VirtuFold');await mkdir(appRoot);await writeFile(path.join(appRoot,'node.exe'),'old Node');await writeFile(path.join(appRoot,'obsolete-packaged.mjs'),'old packaged file');await writeFile(path.join(appRoot,'unknown-user-notes.txt'),'never delete user content');return {root,appRoot,registration:{installLocation:appRoot,values:[{name:'DisplayVersion',kind:'String',value:'0.3.5-beta.2'}]}};}
test('a registered old payload is retained intact and cannot leave obsolete files in the clean new application',async t=>{
 const fixtureData=await fixture(t),{root,appRoot}=fixtureData,state=await prepareInstallerState(fixtureData);await assert.rejects(lstat(appRoot),{code:'ENOENT'});await assert.rejects(assertInstallerLaunchAllowed(appRoot),/Setup is in progress/);
 await mkdir(appRoot);await writeFile(path.join(appRoot,'node.exe'),'new Node');await commitInstallerState({appRoot,validate:async directory=>assert.deepEqual(await readdir(directory),['node.exe'])});await assertInstallerLaunchAllowed(appRoot);
 const prior=path.join(root,'.VirtuFold.previous-'+state.id);assert.equal(await readFile(path.join(prior,'obsolete-packaged.mjs'),'utf8'),'old packaged file');assert.equal(await readFile(path.join(prior,'unknown-user-notes.txt'),'utf8'),'never delete user content');
});
test('failed validation restores previous payload and registration while retaining the failed new payload',async t=>{
 const data=await fixture(t),state=await prepareInstallerState(data);await mkdir(data.appRoot);await writeFile(path.join(data.appRoot,'partial-new-file'),'new partial payload');await assert.rejects(commitInstallerState({appRoot:data.appRoot,validate:async()=>{throw Error('Integrity failed');}}),/Integrity/);
 let restored;await recoverInstallerState({...data,restoreRegistration:async value=>{restored=value;}});assert.deepEqual(restored,data.registration);assert.equal(await readFile(path.join(data.appRoot,'node.exe'),'utf8'),'old Node');assert.equal(await readFile(path.join(data.root,'.VirtuFold.failed-'+state.id,'partial-new-file'),'utf8'),'new partial payload');await assertInstallerLaunchAllowed(data.appRoot);
});
test('explicit package rollback restores the committed older tree and entrypoint snapshot',async t=>{
 const data=await fixture(t);data.registration.entrypoints=[{kind:'programs',exists:true,bytes:'b2xkIHNob3J0Y3V0'},{kind:'startup',exists:false,bytes:''}];await prepareInstallerState(data);await mkdir(data.appRoot);await writeFile(path.join(data.appRoot,'node.exe'),'new Node');await commitInstallerState({appRoot:data.appRoot});let snapshot;await rollbackCommittedInstallerState({...data,restoreRegistration:async value=>{snapshot=value;}});assert.deepEqual(snapshot,data.registration);assert.equal(await readFile(path.join(data.appRoot,'node.exe'),'utf8'),'old Node');await assertInstallerLaunchAllowed(data.appRoot);
});
for(const phase of ['prepared','renamed','quarantined'])test('interrupted '+phase+' transaction is recovered without losing any previous file',async t=>{
 const data=await fixture(t);await assert.rejects(prepareInstallerState({...data,checkpoint:async current=>{if(current===phase)throw Error('Process interrupted');}}),/interrupted/);await recoverInstallerState(data);await recoverInstallerState(data);assert.equal(await readFile(path.join(data.appRoot,'unknown-user-notes.txt'),'utf8'),'never delete user content');assert.equal((await installerState(data.appRoot)).phase,'rolled-back');
});
test('recovery itself can be restarted after the old directory was restored',async t=>{
 const data=await fixture(t);await prepareInstallerState(data);await mkdir(data.appRoot);await writeFile(path.join(data.appRoot,'new.txt'),'failed new');await assert.rejects(recoverInstallerState({...data,checkpoint:async()=>{throw Error('Recovery interrupted');}}),/interrupted/);await recoverInstallerState(data);assert.equal(await readFile(path.join(data.appRoot,'node.exe'),'utf8'),'old Node');
});
test('low space and unregistered user directories are refused before any payload rename',async t=>{
 const data=await fixture(t);await assert.rejects(prepareInstallerState({...data,requiredBytes:100n,availableBytes:async()=>64n*1024n*1024n}),/full new payload/);assert.equal(await installerState(data.appRoot),null);assert.equal(await readFile(path.join(data.appRoot,'node.exe'),'utf8'),'old Node');await assert.rejects(prepareInstallerState({appRoot:data.appRoot}),/Unregistered/);assert.equal(await readFile(path.join(data.appRoot,'unknown-user-notes.txt'),'utf8'),'never delete user content');
});
test('unregistered links cannot redirect payload transactions',{skip:process.platform==='win32'},async t=>{
 const data=await fixture(t),link=path.join(data.root,'link');await symlink(data.appRoot,link);await assert.rejects(prepareInstallerState({appRoot:link}),/link/);assert.equal(await readFile(path.join(data.appRoot,'node.exe'),'utf8'),'old Node');
});
