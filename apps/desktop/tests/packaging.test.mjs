import test from 'node:test';
import {stageRuntime} from '../scripts/stage-runtime.mjs';
import {verifyUpdateBundle} from '../scripts/update-manifest.mjs';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,cp,writeFile,readdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';

test('Linux packages use beta metadata and reproduce bytes; failed preflight preserves outputs', {skip:process.platform!=='linux'||process.arch!=='x64'}, async()=>{
 const root=await mkdtemp(join(tmpdir(),'virtufold-package-test-'));
 try {
  const app=join(root,'apps/desktop');await mkdir(app,{recursive:true});
  for(const name of ['packaging','dist','scripts'])await cp(resolve(name),join(app,name),{recursive:true});
  await mkdir(join(app,'tests'));await cp(resolve('tests/packaged-shell.mjs'),join(app,'tests/packaged-shell.mjs'));
  await mkdir(join(app,'tools'),{recursive:true});await writeFile(join(app,'tools/PROVIDER_NOTICES.txt'),'fixture provider notices');
  for(const file of ['examples/README.md','examples/network-only/main.tf','examples/network-vm/main.tf','examples/two-vm-lab/main.tf','examples/vm-with-devices/main.tf','providers/registry.opentofu.org/codedriverepeat/virtufold/0.5.0/linux_amd64/terraform-provider-virtufold_v0.5.0']){const target=join(app,'tools',file);await mkdir(join(target,'..'),{recursive:true});await writeFile(target,'fixture');}
  await stageRuntime(process.cwd(),app);
  await cp(resolve('tools/opentofu'),join(app,'tools/opentofu'),{recursive:true});
  await cp(resolve('tools/virtufold-seed'),join(app,'tools/virtufold-seed'));
  await mkdir(join(root,'docs/user'),{recursive:true});await writeFile(join(root,'docs/user/en.md'),'fixture docs');
  await writeFile(join(app,'package.json'),JSON.stringify({version:'0.3.0-beta.1'}));
  const run=()=>spawnSync('bash',['packaging/linux.sh'],{cwd:app,env:{...process.env,SOURCE_DATE_EPOCH:'1700000000'},encoding:'utf8'});
  for(let attempt=0;attempt<2;attempt++){const built=run();assert.equal(built.status,0,built.stderr);}
  const dirs=await readdir(join(app,'installers'));assert.equal(dirs.length,2);
  const files=dirs.map(dir=>join(app,'installers',dir,'virtufold_0.3.0~beta1_amd64.deb'));
  const hash=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
  assert.equal(await hash(files[0]),await hash(files[1]));
  assert.match(spawnSync('dpkg-deb',['-f',files[0],'Version'],{encoding:'utf8'}).stdout,/0.3.0~beta1/);
  assert.equal(spawnSync('dpkg-deb',['-f',files[0],'Package'],{encoding:'utf8'}).stdout.trim(),'virtufold');
  // Node 26 needs libatomic.so.1 even on a clean minimal Ubuntu host.
  assert.match(spawnSync('dpkg-deb',['-f',files[0],'Depends'],{encoding:'utf8'}).stdout,/(?:^|,\s*)libatomic1(?:\s*\([^)]*\))?(?:,|\s*$)/);
  const extracted=join(root,'extracted');
  assert.equal(spawnSync('dpkg-deb',['-x',files[0],extracted]).status,0);
  assert.match(await readFile(join(extracted,'usr/bin/virtufold'),'utf8'),/exec \/opt\/virtufold\/node \/opt\/virtufold\/scripts\/installed-launcher\.mjs/);
  const archive=join(app,'installers',dirs[0],'VirtuFold-0.3.0-beta.1-linux-x64-update.tar.gz');
  const expected=(await readFile(archive+'.manifest-sha256','utf8')).trim();
  await verifyUpdateBundle(join(extracted,'opt/virtufold'),expected);
  const candidate=join(root,'update-candidate');await mkdir(candidate);
  assert.equal(spawnSync('tar',['-xzf',archive,'-C',candidate]).status,0);
  await verifyUpdateBundle(candidate,expected);
  assert.match(await readFile(join(extracted,'usr/share/applications/virtufold.desktop'),'utf8'),/Name=VirtuFold\n/);
  assert.equal(JSON.parse(await readFile(join(extracted,'opt/virtufold/node_modules/@xmldom/xmldom/package.json'),'utf8')).version,'0.9.12');
  await rm(join(app,'dist/NOTICE'));assert.notEqual(run().status,0);assert.equal((await readdir(join(app,'installers'))).length,2);
 }finally{await rm(root,{recursive:true,force:true});}
});
