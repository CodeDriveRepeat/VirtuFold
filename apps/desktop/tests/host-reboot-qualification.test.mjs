import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,cp,readFile,rm,lstat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {requireActualHostRestart,hostRestartQualification} from '../../../native/tests/host-reboot-qualification.mjs';

test('host restart qualification rejects application restarts, moved evidence and account changes',()=>{
 const before={platform:'linux',uid:1000,machine:'machine-a',boot:'boot-a'};
 assert.throws(()=>requireActualHostRestart(before,{...before}),/No host restart/);
 assert.throws(()=>requireActualHostRestart(before,{...before,boot:'boot-b',machine:'machine-b'}),/original host/);
 assert.throws(()=>requireActualHostRestart(before,{...before,boot:'boot-b',uid:1001}),/original account/);
 assert.throws(()=>requireActualHostRestart(before,{...before,boot:null}),/Reliable host/);
 assert.doesNotThrow(()=>requireActualHostRestart(before,{...before,boot:'boot-b'}));
});
test('native continuation refuses same boot or elevation without publishing success',{skip:!['linux','win32'].includes(process.platform)||process.getuid?.()===0},async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-host-restart-'));
 try{
  const app=path.join(root,'app'),evidence=path.join(root,'evidence'),data=path.join(root,'guest-disk');
  await mkdir(path.join(app,'scripts'),{recursive:true});
  await cp(new URL('../scripts/owned-lock.mjs',import.meta.url),path.join(app,'scripts/owned-lock.mjs'));
  await writeFile(path.join(app,'application-update.json'),'installed-manifest');await writeFile(data,'disposable-guest');
  let result;
  try{result=await hostRestartQualification({phase:'prepare',app,evidence,files:[data],sourceRevision:'a'.repeat(40)});}
  catch(error){
   if(process.platform!=='win32'||!error.message.includes('not an elevated administrator'))throw error;
   await assert.rejects(lstat(evidence),{code:'ENOENT'});
   return; // Hosted Windows is elevated; verify the account admission instead.
  }
  assert.equal(result.hostRestartQualified,false);
  await assert.rejects(hostRestartQualification({phase:'verify',app,evidence}),/No host restart/);
  assert.ok((await lstat(path.join(evidence,'worker.lock'))).isDirectory());
  assert.match(await readFile(data,'utf8'),/disposable-guest/);
  await assert.rejects(readFile(path.join(evidence,'host-restart-result.json')),{code:'ENOENT'});
 }finally{await rm(root,{recursive:true,force:true});}
});
