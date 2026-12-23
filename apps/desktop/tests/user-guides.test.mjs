import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {compareDocumentation} from './inspect-packaged-documentation.mjs';
const docs=new URL('../../../docs/user/',import.meta.url);
test('all translated guides have complete ordered workflows and valid local links',async()=>{
 let reference;
 for(const language of ['en','fr','es','it','de']){
  const file=new URL(language+'.md',docs),text=await readFile(file,'utf8');
  assert.deepEqual([...text.matchAll(/^## (\d+)\./gm)].map(m=>Number(m[1])),Array.from({length:27},(_,i)=>i+1));
  const images=[...text.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map(m=>m[1]);
  if(reference)assert.deepEqual(images,reference);else reference=images;
  for(const match of text.matchAll(/\]\(([^)]+)\)/g))if(!/^https?:/.test(match[1]))await readFile(new URL(match[1],file));
  for(const name of ['import-source','import-destination','import-review','snapshots-create','snapshots-list','snapshots-restore','snapshots-delete','terminal','automated-lab'])assert(images.includes(`images/workflows/${name}.png`));
 }
 const capture=JSON.parse(await readFile(new URL('images/workflows/capture.json',docs),'utf8'));
 assert.equal(capture.apiMocked,true);assert.equal(capture.realHostMutations,false);assert.equal(capture.guestOsBooted,false);assert.equal(capture.credentialsCaptured,false);
 for(const image of capture.images)assert.equal(createHash('sha256').update(await readFile(new URL('images/workflows/'+image.file,docs))).digest('hex'),image.sha256);
});
test('package comparison rejects changed, missing and unexpected documentation',async()=>{
 const scratch=await mkdtemp(path.join(tmpdir(),'virtufold-doc-test-'));
 try{
  const expected=path.join(scratch,'source'),actual=path.join(scratch,'installed');await mkdir(expected);await mkdir(actual);
  await writeFile(path.join(expected,'en.md'),'guide');await writeFile(path.join(actual,'en.md'),'guide');assert.equal((await compareDocumentation(expected,actual)).length,1);
  await writeFile(path.join(actual,'en.md'),'stale');await assert.rejects(compareDocumentation(expected,actual),/differs/);
  await rm(path.join(actual,'en.md'));await assert.rejects(compareDocumentation(expected,actual),/differs/);
  await writeFile(path.join(actual,'en.md'),'guide');await writeFile(path.join(actual,'extra.md'),'unexpected');await assert.rejects(compareDocumentation(expected,actual),/differs/);
 }finally{await rm(scratch,{recursive:true,force:true});}
});
