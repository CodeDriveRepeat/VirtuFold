import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {prepareInstallerState,recoverInstallerState,commitInstallerState,rollbackCommittedInstallerState,installerState,requireInstallerRecoveryOwner,beginInstallerRemoval,assertInstallerLaunchAllowed} from '../scripts/windows-installer-state.mjs';
import {applyApplicationUpdate,rollbackApplication} from '../scripts/update-management.mjs';
const owner={host:'win32:11111111-1111-4111-8111-111111111111',boot:'win32:22222222-2222-4222-8222-222222222222',pid:101,start:'123456'},transaction={...owner,pid:202,start:'789012'};
const admission=processStart=>state=>requireInstallerRecoveryOwner(state,{transaction,processStart});
test('recovery admits its own Setup, a proven-dead prior process or a previous boot',async()=>{
 const unexpected=()=>{throw Error('Process lookup should not be needed');};
 await requireInstallerRecoveryOwner({setupOwner:owner},{transaction:owner,processStart:unexpected});
 await requireInstallerRecoveryOwner({setupOwner:{...owner,boot:'win32:33333333-3333-4333-8333-333333333333'}},{transaction,processStart:unexpected});
 await admission(async()=>null)({setupOwner:owner});
 await admission(async()=>String(Number(owner.start)+1))({setupOwner:owner});
});
test('live, unknown, unreadable and foreign-host original Setup ownership remains blocked',async()=>{
 await assert.rejects(admission(async()=>owner.start)({setupOwner:owner}),/still active/);
 await assert.rejects(admission(async()=>undefined)({setupOwner:owner}),/cannot be identified/);
 await assert.rejects(admission(async()=>null)({setupOwner:null}),/unresolved/);
 await assert.rejects(admission(async()=>null)({setupOwner:{...owner,host:'win32:44444444-4444-4444-8444-444444444444'}}),/another host/);
 await assert.rejects(admission(async()=>{throw Error('Process access denied');})({setupOwner:owner}),/access denied/);
});
async function fixture(t){
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-setup-owner-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const appRoot=path.join(root,'VirtuFold');await mkdir(appRoot);await writeFile(path.join(appRoot,'node.exe'),'old payload');
 const state=await prepareInstallerState({appRoot,setupOwner:owner,registration:{installLocation:appRoot,values:[]}});
 await mkdir(appRoot);await writeFile(path.join(appRoot,'node.exe'),'new payload');return {root,appRoot,state};
}
test('a surviving Setup blocks recovery after its neutral helper died, before any rename',async t=>{
 const data=await fixture(t),previous=path.join(data.root,'.VirtuFold.previous-'+data.state.id);
 await assert.rejects(recoverInstallerState({...data,assertRecoveryAllowed:admission(async()=>owner.start)}),/still active/);
 assert.equal(await readFile(path.join(data.appRoot,'node.exe'),'utf8'),'new payload');assert.equal(await readFile(path.join(previous,'node.exe'),'utf8'),'old payload');assert.equal((await installerState(data.appRoot)).phase,'quarantined');
 await recoverInstallerState({...data,assertRecoveryAllowed:admission(async()=>null)});assert.equal(await readFile(path.join(data.appRoot,'node.exe'),'utf8'),'old payload');
});
test('manual package rollback cannot change the committed journal while original Setup survives',async t=>{
 const data=await fixture(t);await commitInstallerState(data);
 await assert.rejects(rollbackCommittedInstallerState({...data,assertRecoveryAllowed:admission(async()=>owner.start)}),/still active/);
 assert.equal((await installerState(data.appRoot)).phase,'committed');assert.equal(await readFile(path.join(data.appRoot,'node.exe'),'utf8'),'new payload');
});
test('a surviving uninstaller remains an admission barrier after its neutral helper dies',async t=>{
 const data=await fixture(t);await commitInstallerState(data);
 await beginInstallerRemoval({...data,setupOwner:transaction,assertRecoveryAllowed:admission(async()=>null)});
 await unlink(path.join(data.appRoot,'node.exe')); // The original uninstaller is midway through removal.
 await assert.rejects(assertInstallerLaunchAllowed(data.appRoot),/removal/);
 await assert.rejects(rollbackCommittedInstallerState(data),/removal/);
 const next={...transaction,pid:303,start:'999999'},live=state=>requireInstallerRecoveryOwner(state,{transaction:next,processStart:async pid=>pid===transaction.pid?transaction.start:null});
 await assert.rejects(recoverInstallerState({...data,assertRecoveryAllowed:live}),/still active/);
 assert.deepEqual((await installerState(data.appRoot)).uninstallOwner,transaction);
 await assert.rejects(readFile(path.join(data.appRoot,'node.exe')),{code:'ENOENT'});
 const dead=state=>requireInstallerRecoveryOwner(state,{transaction:next,processStart:async()=>null});
 await recoverInstallerState({...data,assertRecoveryAllowed:dead});
 assert.equal((await installerState(data.appRoot)).uninstallOwner,null);
 await assert.rejects(readFile(path.join(data.appRoot,'node.exe')),{code:'ENOENT'}); // Do not resurrect the removed application.
 assert.equal(await readFile(path.join(data.root,'.VirtuFold.previous-'+data.state.id,'node.exe'),'utf8'),'old payload');
 await prepareInstallerState({...data,setupOwner:next,registration:{installLocation:data.appRoot,values:[]},assertRecoveryAllowed:dead});
 await mkdir(data.appRoot);await writeFile(path.join(data.appRoot,'node.exe'),'repaired application');await commitInstallerState(data);await assertInstallerLaunchAllowed(data.appRoot);
});
test('managed activation and rollback refuse an interrupted native Setup before touching guests',{skip:process.platform!=='win32'},async t=>{
 const data=await fixture(t),home=path.join(data.root,'home');await mkdir(home);
 const blocked=async()=>{throw Error('Guest admission must not run during interrupted Setup');};
 await assert.rejects(applyApplicationUpdate({base:data.appRoot,home,candidate:path.join(data.root,'missing-candidate'),expectedManifestSha256:'a'.repeat(64),assertQuiescent:blocked}),/Setup is in progress/);
 await assert.rejects(rollbackApplication({base:data.appRoot,home,assertQuiescent:blocked}),/Setup is in progress/);
 assert.equal(await readFile(path.join(data.appRoot,'node.exe'),'utf8'),'new payload');assert.equal((await installerState(data.appRoot)).phase,'quarantined');
});
