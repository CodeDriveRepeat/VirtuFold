import {bundleTofu} from './bundle-tofu.mjs';
import {prepareTerminal} from './prepare-terminal.mjs';
import {execFileSync} from 'node:child_process';
import {mkdir,cp,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const app=fileURLToPath(new URL('../',import.meta.url)),root=path.resolve(app,'../../'),source=path.join(root,'providers/virtufold'),tools=path.join(app,'tools');
await prepareTerminal(app);
const goos=process.platform==='win32'?'windows':process.platform==='darwin'?'darwin':'linux',arch=process.arch==='x64'?'amd64':process.arch==='arm64'?'arm64':null;
if(!arch)throw Error('Unsupported provider architecture');
const output=path.join(tools,'providers/registry.opentofu.org/codedriverepeat/virtufold/0.2.0',goos+'_'+arch);
// Discard generated tooling so stale or vulnerable provider versions cannot be packaged.
await rm(tools,{recursive:true,force:true});
await mkdir(output,{recursive:true});
execFileSync('go',['build','-trimpath','-buildvcs=false','-o',path.join(output,'terraform-provider-virtufold_v0.2.0'+(process.platform==='win32'?'.exe':'')),'.'],{cwd:source,stdio:'inherit',env:{...process.env,CGO_ENABLED:'0',GOOS:goos,GOARCH:arch}});
execFileSync('go',['build','-trimpath','-buildvcs=false','-o',path.join(tools,'virtufold-seed'+(process.platform==='win32'?'.exe':'')),'./cmd/virtufold-seed'],{cwd:source,stdio:'inherit',env:{...process.env,CGO_ENABLED:'0',GOOS:goos,GOARCH:arch}});
await cp(path.join(root,'docs/user/examples'),path.join(tools,'examples'),{recursive:true});
await mkdir(path.join(tools,'provider-source'),{recursive:true});
for(const file of await readdir(source))if(/\.(go|sum|mod|md)$/.test(file))await cp(path.join(source,file),path.join(tools,'provider-source',file));
for(const dir of ['cmd','internal'])await cp(path.join(source,dir),path.join(tools,'provider-source',dir),{recursive:true});
await cp(path.join(root,'LICENSE'),path.join(tools,'provider-source/LICENSE'));
execFileSync('go',['mod','download','all'],{cwd:source,stdio:'inherit'});
const modules=execFileSync('go',['list','-m','-f','{{.Path}}|{{.Version}}|{{.Dir}}','all'],{cwd:source,encoding:'utf8'}).trim().split('\n');
let notices='VirtuFold provider dependency notices. Unmodified module sources are available through the listed Go module paths and versions (https://proxy.golang.org/); go.mod and go.sum are included.\n';
for(const line of modules.slice(1)){
 const [name,version,dir]=line.split('|');let found=false;
 for(const file of await readdir(dir)){if(!/^(LICENSE|COPYING|NOTICE)(\.|-|$)/i.test(file))continue;try{notices+='\n===== '+name+' '+version+' / '+file+' =====\n'+await readFile(path.join(dir,file),'utf8');found=true;}catch(e){if(e.code!=='EISDIR')throw e;}}
 if(!found)throw Error('Missing module license: '+name);
}
const goroot=execFileSync('go',['env','GOROOT'],{encoding:'utf8'}).trim();notices+='\n===== Go runtime =====\n'+await readFile(path.join(goroot,'LICENSE'),'utf8');
await writeFile(path.join(tools,'PROVIDER_NOTICES.txt'),notices+'\n');
console.log('Built VirtuFold provider 0.2.0 for '+goos+'_'+arch);

await bundleTofu(tools,path.join(root,'.native-build/opentofu'));
