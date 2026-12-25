import {createHash, randomUUID} from 'node:crypto';
import {readFile, readdir, stat, writeFile} from 'node:fs/promises';
import {join, relative, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fileDigest} from './update-manifest.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export async function buildEvidence(root, directory, revision) {
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(revision || '')) throw Error('Exact source revision required');
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const lock = await readFile(join(root, 'package-lock.json'));
  const npm = JSON.parse(await readFile(join(root, 'dist/npm-dependencies.json'), 'utf8'));
  const artifacts = [],updates=[];
  async function inspect(folder) {
    for (const item of await readdir(folder, {withFileTypes:true})) {
      const path = join(folder, item.name);
      if (item.isSymbolicLink()) throw Error(`Symlink in candidate output: ${item.name}`);
      if (item.isDirectory()) await inspect(path);
      else if (/\.(deb|exe|pkg)$/.test(item.name)) artifacts.push({path:relative(directory,path).replaceAll('\\','/'),sha256:sha256(await readFile(path)),size:(await stat(path)).size});
      else if(item.name.endsWith('-update.tar.gz')){
        const sidecar=await readFile(path+'.manifest-sha256'),manifestSha256=sidecar.toString().trim();
        if(!/^[a-f0-9]{64}$/.test(manifestSha256))throw Error('Invalid update manifest digest sidecar');
        updates.push({path:relative(directory,path).replaceAll('\\','/'),sha256:await fileDigest(path),size:(await stat(path)).size,manifestSha256,sidecarSha256:sha256(sidecar)});
      }
    }
  }
  await inspect(directory);
  if (!artifacts.length) throw Error('No candidate installers found');
  artifacts.sort((a,b)=>a.path.localeCompare(b.path));
  const created = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const packages = npm.packages.map((item,index)=>({name:item.name,SPDXID:`SPDXRef-Package-${index}`,versionInfo:item.version,downloadLocation:item.resolved,filesAnalyzed:false,licenseConcluded:'NOASSERTION',licenseDeclared:item.license,copyrightText:'NOASSERTION',sourceInfo:`Locked npm production set; not proof of shipped inclusion. Integrity: ${item.integrity}`}));
  const sbom = {spdxVersion:'SPDX-2.3',dataLicense:'CC0-1.0',SPDXID:'SPDXRef-DOCUMENT',name:`VirtuFold ${manifest.version} production npm inventory ONLY`,documentNamespace:`https://github.com/CodeDriveRepeat/VirtuFold/spdx/${randomUUID()}`,creationInfo:{creators:['Tool: virtufold-build-evidence-1'],created},comment:'Partial declared npm inventory. Node, QEMU, native libraries, firmware, OS and build tools excluded; not a complete distribution SBOM.',packages,relationships:packages.map(item=>({spdxElementId:'SPDXRef-DOCUMENT',relationshipType:'DESCRIBES',relatedSpdxElement:item.SPDXID}))};
  const evidence = {scope:'Unsigned build observations, not authenticated provenance or release qualification',created,sourceRevision:revision,version:manifest.version,platform:process.platform,architecture:process.arch,node:process.versions.node,lockSha256:sha256(lock),sourceArchiveSha256:null,workflowRun:process.env.GITHUB_RUN_ID || null,workflowAttempt:process.env.GITHUB_RUN_ATTEMPT || null,runnerImage:process.env.ImageOS || null,runnerImageVersion:process.env.ImageVersion || null,artifacts,updates,releaseApproved:false};
  try {
    const archive = (await readFile(join(root,'../../source-archive.sha256'),'utf8')).trim().split(/\s+/)[0];
    if (!/^[a-f0-9]{64}$/.test(archive)) throw Error('Invalid source archive digest');
    evidence.sourceArchiveSha256 = archive;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  await writeFile(join(directory,'build-observations.json'),JSON.stringify(evidence,null,2)+'\n');
  await writeFile(join(directory,'npm.spdx.json'),JSON.stringify(sbom,null,2)+'\n');
  await writeFile(join(directory,'SHA256SUMS'),[...artifacts.map(item=>`${item.sha256}  ${item.path}`),...updates.flatMap(item=>[`${item.sha256}  ${item.path}`,`${item.sidecarSha256}  ${item.path}.manifest-sha256`])].join('\n')+'\n');
  return evidence;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await buildEvidence(process.cwd(),resolve(process.argv[2] || 'installers'),process.env.GITHUB_SHA || process.env.VIRTUFOLD_SOURCE_REVISION);
}
