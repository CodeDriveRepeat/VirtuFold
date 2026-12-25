import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {buildEvidence} from '../scripts/build-evidence.mjs';
test('candidate evidence binds local update archive and manifest sidecar without counting them as installers',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-update-evidence-'));t.after(()=>rm(root,{recursive:true,force:true}));const output=path.join(root,'installers');await mkdir(output);await mkdir(path.join(root,'dist'));
 await writeFile(path.join(root,'package.json'),JSON.stringify({version:'1.0.0'}));await writeFile(path.join(root,'package-lock.json'),'fixture lock');await writeFile(path.join(root,'dist/npm-dependencies.json'),JSON.stringify({packages:[]}));
 await writeFile(path.join(output,'virtufold_1.0.0_amd64.deb'),'installer');await writeFile(path.join(output,'VirtuFold-1.0.0-linux-x64-update.tar.gz'),'local update');await writeFile(path.join(output,'VirtuFold-1.0.0-linux-x64-update.tar.gz.manifest-sha256'),'a'.repeat(64)+'\n');
 const record=await buildEvidence(root,output,'b'.repeat(40));assert.equal(record.artifacts.length,1);assert.equal(record.updates.length,1);assert.equal(record.updates[0].manifestSha256,'a'.repeat(64));assert.equal((await readFile(path.join(output,'SHA256SUMS'),'utf8')).trim().split('\n').length,3);
 await writeFile(path.join(output,'VirtuFold-1.0.0-linux-x64-update.tar.gz.manifest-sha256'),'invalid');await assert.rejects(buildEvidence(root,output,'b'.repeat(40)),/Invalid update manifest digest/);
});
