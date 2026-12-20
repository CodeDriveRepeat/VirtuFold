import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';

test('an unsupported Node runtime cannot install a broken desktop launcher',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'virtufold-launcher-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const script=new URL('../scripts/launcher.mjs',import.meta.url).href;
 const code=`import os from 'node:os';import {syncBuiltinESMExports} from 'node:module';os.homedir=()=>${JSON.stringify(dir)};syncBuiltinESMExports();Object.defineProperty(process.versions,'node',{value:'18.19.1'});await import(${JSON.stringify(script)});`;
 await assert.rejects(promisify(execFile)(process.execPath,['--input-type=module','-e',code]),error=>/requires Node 22/.test(error.stderr));
 assert.deepEqual(await readdir(dir),[]);
});
