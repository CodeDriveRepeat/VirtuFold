import {mkdtemp,mkdir,readFile,writeFile,cp,chmod,rm,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execute=promisify(execFile);
export const tofuVersion='1.13.13+virtufold.1';
const upstreamVersion='1.13.13',sourceSha256='79ceaf0931988d675d5280d7075e1aec6ea925a2655c76e21ef34b5e91fd96df';
const sourceUrl=`https://codeload.github.com/opentofu/opentofu/zip/refs/tags/v${upstreamVersion}`;
const patchFile=fileURLToPath(new URL('../../../native/patches/opentofu-1.13.13-dependencies.patch',import.meta.url));
export function tofuTarget(platform=process.platform,arch=process.arch){const target=(platform==='win32'?'windows':platform)+'_'+(arch==='x64'?'amd64':arch);if(!['darwin_amd64','darwin_arm64','linux_amd64','windows_amd64'].includes(target))throw Error('Unsupported bundled OpenTofu platform: '+target);return {target,sha256:sourceSha256,filename:`opentofu_${upstreamVersion}_source.zip`,binary:platform==='win32'?'tofu.exe':'tofu'};}
export async function bundleTofu(tools,cache,{fetchImpl=fetch,platform=process.platform,arch=process.arch}={}){
 const target=tofuTarget(platform,arch);await mkdir(cache,{recursive:true});const archive=path.join(cache,target.filename);
 let bytes=await readFile(archive).catch(e=>{if(e.code!=='ENOENT')throw e;});
 if(!bytes){const response=await fetchImpl(sourceUrl,{signal:AbortSignal.timeout(600000)});if(!response.ok)throw Error('OpenTofu release download failed: '+response.status);const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;if(size>128*1024*1024)throw Error('OpenTofu archive exceeds its size limit');chunks.push(chunk)}bytes=Buffer.concat(chunks);}
 if(createHash('sha256').update(bytes).digest('hex')!==target.sha256)throw Error('OpenTofu archive SHA-256 mismatch; refusing to extract or package it.');
 await writeFile(archive,bytes,{flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e});
 const scratch=await mkdtemp(path.join(tmpdir(),'virtufold-tofu-'));
 try{
  execFileSync(process.platform==='win32'?'tar.exe':'unzip',process.platform==='win32'?['-xf',archive,'-C',scratch]:['-q',archive,'-d',scratch],{stdio:'pipe'});
  const source=path.join(scratch,'opentofu-'+upstreamVersion),destination=path.join(tools,'opentofu');await mkdir(destination,{recursive:true});
  execFileSync('git',['-C',source,'apply','--check',patchFile],{stdio:'pipe'});execFileSync('git',['-C',source,'apply',patchFile],{stdio:'pipe'});
  execFileSync('go',['test','./version'],{cwd:source,stdio:'inherit'});
  const [goos,goarch]=target.target.split('_');
  execFileSync('go',['build','-mod=readonly','-trimpath','-buildvcs=false','-ldflags=-s -w -X github.com/opentofu/opentofu/version.dev=no','-o',path.join(destination,target.binary),'./cmd/tofu'],{cwd:source,stdio:'inherit',env:{...process.env,CGO_ENABLED:'0',GOOS:goos,GOARCH:goarch}});
  await cp(path.join(source,'LICENSE'),path.join(destination,'LICENSE'));
  if(platform!=='win32')await chmod(path.join(destination,target.binary),0o755);
  const metadata=JSON.parse(execFileSync('go',['version','-m','-json',path.join(destination,target.binary)],{encoding:'utf8'}));
  if(metadata.Main?.Path!=='github.com/opentofu/opentofu')throw Error('Bundled OpenTofu build identity mismatch');
  await mkdir(path.join(destination,'source'),{recursive:true});await cp(archive,path.join(destination,'source',target.filename));await cp(patchFile,path.join(destination,'source/dependency-updates.patch'));
  const patchSha256=createHash('sha256').update(await readFile(patchFile)).digest('hex');
  let notices=`VirtuFold's dependency-patched OpenTofu ${tofuVersion}, MPL-2.0. Based on upstream ${upstreamVersion}.\nOriginal source: https://github.com/opentofu/opentofu/tree/v${upstreamVersion}\nComplete source archive and changes are included under source/. Rebuild: extract the archive, apply dependency-updates.patch with git apply, then CGO_ENABLED=0 go build -mod=readonly -trimpath -buildvcs=false -ldflags="-s -w -X github.com/opentofu/opentofu/version.dev=no" ./cmd/tofu using Go 1.27.5 or later.\nSource SHA-256: ${target.sha256}\nPatch SHA-256: ${patchSha256}\n\n`+await readFile(path.join(destination,'LICENSE'),'utf8');
  const dependencies=[...metadata.Deps],entries=[];
  await Promise.all(Array.from({length:8},async()=>{while(dependencies.length){const dep=dependencies.shift(),actual=dep.Replace??dep;let texts=[];
   if(actual.Path.startsWith('./')){
    if(actual.Path!=='./go-vendor/go-getter')throw Error('Unrecognized OpenTofu source replacement');
    texts=[await readFile(path.join(source,'go-vendor/go-getter/LICENSE'),'utf8')];
   }else{
    const {stdout}=await execute('go',['mod','download','-json',actual.Path+'@'+actual.Version],{timeout:300000,maxBuffer:1048576});const downloaded=JSON.parse(stdout);if(downloaded.Error||!downloaded.Dir||downloaded.Sum!==actual.Sum)throw Error('OpenTofu dependency source verification failed: '+actual.Path);
    for(const name of await readdir(downloaded.Dir))if(/^(LICENSE|COPYING|NOTICE)([.-]|$)/i.test(name)){try{texts.push(await readFile(path.join(downloaded.Dir,name),'utf8'))}catch(e){if(e.code!=='EISDIR')throw e}}
   }
   if(!texts.length)throw Error('Missing OpenTofu dependency license: '+actual.Path);entries.push({name:dep.Path,version:dep.Version,source:actual.Path,text:texts.join('\n')});
  }}));
  for(const item of entries.sort((a,b)=>a.name.localeCompare(b.name)))notices+=`\n===== ${item.name} ${item.version} (${item.source}) =====\n${item.text}\n`;
  const goroot=execFileSync('go',['env','GOROOT'],{encoding:'utf8'}).trim();notices+='\n===== Go runtime =====\n'+await readFile(path.join(goroot,'LICENSE'),'utf8');
  await writeFile(path.join(destination,'THIRD_PARTY_NOTICES.txt'),notices);await writeFile(path.join(destination,'provenance.json'),JSON.stringify({version:tofuVersion,upstreamVersion,dependencyPatched:true,...target,source:`https://github.com/opentofu/opentofu/tree/v${upstreamVersion}`,patchSha256,build:metadata},null,2)+'\n');
 }finally{await rm(scratch,{recursive:true,force:true})}
 execFileSync('go',['run','golang.org/x/vuln/cmd/govulncheck@v1.11.0','-mode=binary',path.join(tools,'opentofu',target.binary)],{stdio:'inherit'});
 console.log('Bundled verified OpenTofu '+tofuVersion+' for '+target.target);
}
