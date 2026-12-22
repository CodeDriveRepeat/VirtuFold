// Extract and inspect a local candidate without executing Windows Setup.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdir,readdir,lstat} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {verifyRuntime} from '../../apps/desktop/scripts/runtime-manifest.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),candidate=path.resolve(process.argv[2]??'');
assert.equal(path.dirname(candidate),path.join(root,'apps/desktop/installers'));
assert.match(path.basename(candidate),/^\d+\.\d+\.\d+-(?:alpha|beta|rc)\.\d+-[a-f0-9-]{36}$/);
assert.equal((await lstat(candidate)).isSymbolicLink(),false);
const metadata=JSON.parse((await readFile(path.join(candidate,'windows-candidate.json'),'utf8')).replace(/^\uFEFF/,''));
assert.equal(metadata.nodeVersion,'26.15.1');assert.equal(metadata.qemuVersion,'11.2.0');
const installer=(await readdir(candidate)).filter(name=>name.endsWith('.exe'));assert.equal(installer.length,1);
const hash=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
assert.equal(await hash(path.join(candidate,installer[0])),metadata.installerSha256.toLowerCase());
const evidence=path.join(root,'apps/desktop/test-evidence','candidate-'+randomUUID());await mkdir(evidence);
const payload=path.join(evidence,'payload');
await promisify(execFile)(path.join(root,'.native-build/msys64/ucrt64/bin/innex.exe'),['--extract',payload,path.join(candidate,installer[0])],{windowsHide:true,timeout:180000,maxBuffer:4*1024*1024});
const checked=await verifyRuntime(path.join(payload,'qemu'));
assert.equal(await hash(path.join(payload,'qemu/virtufold-runtime.json')),metadata.runtimeManifestSha256.toLowerCase());
assert.equal(await hash(path.join(payload,'node.exe')),await hash(path.join(root,'.native-build/node-v'+metadata.nodeVersion+'-win-x64/node.exe')));
let applicationFiles=0;
async function compare(source,target){
 for(const entry of await readdir(source,{withFileTypes:true})){
  assert.ok(entry.isFile()||entry.isDirectory(),'Unexpected source link');
  if(entry.isDirectory())await compare(path.join(source,entry.name),path.join(target,entry.name));
  else{assert.equal(await hash(path.join(source,entry.name)),await hash(path.join(target,entry.name)),'Candidate differs from current application file '+entry.name);applicationFiles++;}
 }
}
for(const folder of ['scripts','dist','node_modules/ws'])await compare(path.join(root,'apps/desktop',folder),path.join(payload,folder));
await compare(path.join(root,'docs/user'),path.join(payload,'user'));
for(const helper of ['ensure-rdp.ps1','ensure-ssh.ps1']){
 assert.equal(await hash(path.join(root,'apps/desktop/packaging',helper)),await hash(path.join(payload,helper)),'Embedded prerequisite differs: '+helper);
 applicationFiles++;
}
const result={evidence,candidate,installerSha256:metadata.installerSha256.toLowerCase(),runtimeFiles:checked.files,applicationFiles,nodeMatches:true,setupExecuted:false,scope:'Extracted payload integrity; clean installation and guest acceptance remain separate'};
await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
