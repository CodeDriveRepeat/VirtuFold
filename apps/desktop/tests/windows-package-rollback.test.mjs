import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rename,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {prepareInstallerState,commitInstallerState,rollbackCommittedInstallerState,installerState} from '../scripts/windows-installer-state.mjs';
async function upgraded(t){
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-native-rollback-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const appRoot=path.join(root,'VirtuFold');await mkdir(appRoot);await writeFile(path.join(appRoot,'node.exe'),'old payload');await writeFile(path.join(appRoot,'user-notes'),'retained user content');
 const registration={installLocation:appRoot,values:[{name:'DisplayVersion',kind:'String',value:'old'}]};
 const state=await prepareInstallerState({appRoot,registration});await mkdir(appRoot);await writeFile(path.join(appRoot,'node.exe'),'new payload');await commitInstallerState({appRoot});
 return {root,appRoot,registration,state,prior:path.join(root,'.VirtuFold.previous-'+state.id)};
}
test('native package rollback restores retained application and registration, preserving both trees',async t=>{
 const fixture=await upgraded(t);let registration;
 await rollbackCommittedInstallerState({...fixture,restoreRegistration:async value=>{registration=value;}});
 assert.equal(await readFile(path.join(fixture.appRoot,'node.exe'),'utf8'),'old payload');
 assert.equal(await readFile(path.join(fixture.appRoot,'user-notes'),'utf8'),'retained user content');
 assert.equal(await readFile(path.join(fixture.root,'.VirtuFold.failed-'+fixture.state.id,'node.exe'),'utf8'),'new payload');
 assert.deepEqual(registration,fixture.registration);assert.equal((await installerState(fixture.appRoot)).phase,'rolled-back');
 await assert.rejects(rollbackCommittedInstallerState(fixture),/No committed prior/);
});
test('replaced retained directory cannot redirect a committed native package rollback',async t=>{
 const fixture=await upgraded(t);await rename(fixture.prior,fixture.prior+'.saved');await mkdir(fixture.prior);await writeFile(path.join(fixture.prior,'node.exe'),'different application');
 await assert.rejects(rollbackCommittedInstallerState(fixture),/identity changed/);
 assert.equal(await readFile(path.join(fixture.appRoot,'node.exe'),'utf8'),'new payload');assert.equal((await installerState(fixture.appRoot)).phase,'committed');
 assert.equal(await readFile(path.join(fixture.prior+'.saved','user-notes'),'utf8'),'retained user content');
});
test('modified retained files do not disable the intact current application',async t=>{
 const fixture=await upgraded(t);await writeFile(path.join(fixture.prior,'node.exe'),'modified previous executable');
 await assert.rejects(rollbackCommittedInstallerState(fixture),/contents changed/);assert.equal((await installerState(fixture.appRoot)).phase,'committed');assert.equal(await readFile(path.join(fixture.appRoot,'node.exe'),'utf8'),'new payload');
});
