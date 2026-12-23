import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function files(root){
 const result=[];
 async function walk(dir){for(const item of await readdir(dir,{withFileTypes:true})){
  const file=path.join(dir,item.name);
  if(item.isDirectory())await walk(file);
  else {assert(item.isFile(),`Unexpected documentation entry: ${file}`);result.push({path:path.relative(root,file).replaceAll('\\','/'),sha256:hash(await readFile(file))});}
 }}
 await walk(root);return result.sort((a,b)=>a.path.localeCompare(b.path));
}
export async function compareDocumentation(expected,actual){
 const source=await files(expected);
 assert(source.length>0,'Empty source documentation');
 assert.deepEqual(await files(actual),source,'Packaged documentation differs from source');
 return source;
}
async function inspect(){
 const app=fileURLToPath(new URL('../',import.meta.url));
 const suffix=process.platform==='darwin'?'.pkg':'.deb';
 const installers=path.join(app,'installers');
 const candidates=(await readdir(installers,{recursive:true})).filter(file=>file.endsWith(suffix));
 assert.equal(candidates.length,1,'Expected one freshly built installer');
 const installer=path.join(installers,candidates[0]),scratch=await mkdtemp(path.join(tmpdir(),'virtufold-docs-'));
 try{
  const expanded=path.join(scratch,'expanded');
  if(process.platform==='darwin')execFileSync('pkgutil',['--expand-full',installer,expanded]);
  else execFileSync('dpkg-deb',['--extract',installer,expanded]);
  const roots=(await readdir(expanded,{recursive:true,withFileTypes:true})).filter(item=>item.isDirectory()&&(item.name==='help'||item.name==='user')).map(item=>path.join(item.parentPath,item.name));
  const guides=[];for(const root of roots){try{await readFile(path.join(root,'en.md'));guides.push(root);}catch(error){if(error.code!=='ENOENT')throw error;}}
  assert.equal(guides.length,1,'Expected one extracted user guide directory');
  const records=await compareDocumentation(path.resolve(app,'../../docs/user'),guides[0]);
  await writeFile(path.join(installers,'packaged-documentation.json'),JSON.stringify({scope:'Exact extracted package documentation comparison; not native install or guest qualification',sourceRevision:process.env.GITHUB_SHA||execFileSync('git',['rev-parse','HEAD'],{cwd:app,encoding:'utf8'}).trim(),installer:path.basename(installer),installerSha256:hash(await readFile(installer)),files:records},null,2)+'\n');
  console.log(`Verified ${records.length} packaged documentation files in ${path.basename(installer)}`);
 }finally{await rm(scratch,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)await inspect();
