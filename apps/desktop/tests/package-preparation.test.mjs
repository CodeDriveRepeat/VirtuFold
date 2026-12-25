import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
test('installed CLI can prepare native package maintenance without an update candidate',{skip:process.getuid?.()===0},async()=>{
 const home=await mkdtemp(path.join(tmpdir(),'virtufold-prepare-package-'));
 try{
  await mkdir(path.join(home,'VMs'),{recursive:true});const data=path.join(home,'VMs','retained-data');await writeFile(data,'retain me');
  const {stdout}=await promisify(execFile)(process.execPath,[fileURLToPath(new URL('../scripts/update-cli.mjs',import.meta.url)),'prepare-package','--backend','direct'],{env:{...process.env,HOME:home,USERPROFILE:home,XDG_STATE_HOME:path.join(home,'.local/state')},timeout:30000});
  assert.deepEqual(JSON.parse(stdout),{quiescent:true});assert.equal(await readFile(data,'utf8'),'retain me');
 }finally{await rm(home,{recursive:true,force:true});}
});
