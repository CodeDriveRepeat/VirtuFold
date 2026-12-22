import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {buildEvidence} from '../scripts/build-evidence.mjs';

test('candidate evidence binds exact bytes and rejects missing identity or symlink inputs',async()=>{
  const root=await mkdtemp(join(tmpdir(),'virtufold-build-evidence-'));
  try {
    const output=join(root,'candidate');await mkdir(output);await mkdir(join(root,'dist'));
    await writeFile(join(root,'package.json'),JSON.stringify({version:'0.3.0-beta.1'}));
    await writeFile(join(root,'package-lock.json'),'{}');
    await writeFile(join(root,'dist/npm-dependencies.json'),JSON.stringify({packages:[{name:'example',version:'1',license:'MIT',resolved:'https://example.invalid/package',integrity:'sha512-example'}]}));
    await assert.rejects(buildEvidence(root,output,''),/Exact source revision/);
    await assert.rejects(buildEvidence(root,output,'a'.repeat(64)),/No candidate installers/);
    await writeFile(join(output,'test.deb'),'fixture package');
    const observed=await buildEvidence(root,output,'a'.repeat(64));
    assert.equal(observed.artifacts[0].sha256,createHash('sha256').update('fixture package').digest('hex'));
    assert.equal(observed.releaseApproved,false);
    assert.match(await readFile(join(output,'SHA256SUMS'),'utf8'),/test.deb/);
    assert.match(JSON.parse(await readFile(join(output,'npm.spdx.json'),'utf8')).comment,/not a complete/);
    // Directory junctions exercise the same rejection without requiring the
    // Windows privilege for file symlinks. Never traverse the fixture link.
    await symlink(process.platform==='win32'?root:join(output,'test.deb'),join(output,'extra.deb'),process.platform==='win32'?'junction':'file');
    await assert.rejects(buildEvidence(root,output,'a'.repeat(64)),/Symlink/);
  } finally {await rm(root,{recursive:true,force:true});}
});
