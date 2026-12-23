import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,symlink,lstat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile),workflow=new URL('../../../.github/workflows/alpha.yml',import.meta.url);
test('Intel runner preparation removes conflicting Python links while preserving other files',{skip:process.platform==='win32'?'POSIX fixture for the macOS runner':false},async t=>{
 const text=await readFile(new URL('../packaging/macos.sh',import.meta.url),'utf8'),script=text.match(/# Homebrew's newer Python[\s\S]*?(?=sources=)/)?.[0];assert(script,'Runner preparation step exists');
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-macos-runner-'));t.after(()=>rm(root,{recursive:true,force:true}));const bin=path.join(root,'bin');await mkdir(bin);
 await writeFile(path.join(bin,'uname'),'#!/bin/sh\necho x86_64\n',{mode:0o700});
 const brew=path.join(bin,'brew');await writeFile(brew,'#!/bin/bash\ncase "$1" in\n--prefix) echo "$VIRTUFOLD_FIXTURE_PREFIX";;\nlist) echo "python@3.14 3.14.7";;\nunlink) echo "$2" >> "$VIRTUFOLD_FIXTURE_PREFIX/unlinked";;\n*) exit 2;;\nesac\n',{mode:0o700});
 const known=path.join(bin,'python3.15');await symlink('/Library/Frameworks/Python.framework/Versions/3.15/bin/python3.15',known);
 const relative=path.join(bin,'pip3.15');await symlink(path.relative(bin,'/Library/Frameworks/Python.framework/Versions/3.15/bin/pip3.15'),relative);
 const other=path.join(bin,'pip3');await symlink('/unrelated/python/bin/pip3',other);
 const regular=path.join(bin,'python3.15-config');await writeFile(regular,'preserve');
 await run('bash',['-c',script],{env:{...process.env,PATH:bin+path.delimiter+process.env.PATH,VIRTUFOLD_FIXTURE_PREFIX:root,CI:'true'}});
 await assert.rejects(lstat(known),{code:'ENOENT'});await assert.rejects(lstat(relative),{code:'ENOENT'});assert((await lstat(other)).isSymbolicLink());assert.equal(await readFile(regular,'utf8'),'preserve');assert.equal((await readFile(path.join(root,'unlinked'),'utf8')).trim(),'python@3.14');
 await symlink('/Library/Frameworks/Python.framework/Versions/3.15/bin/python3.15',known);
 await run('bash',['-c',script],{env:{...process.env,PATH:bin+path.delimiter+process.env.PATH,VIRTUFOLD_FIXTURE_PREFIX:root,CI:'false'}});assert((await lstat(known)).isSymbolicLink());
});
test('release source selection requires a full SHA before downloading',{skip:process.platform==='win32'?'Bash workflow fixture':false},async()=>{
 const text=await readFile(workflow,'utf8'),guard=text.split('\n').find(line=>line.includes('Exact source SHA required')).trim();assert(guard);
 for(const value of ['a'.repeat(40),'b'.repeat(64)])await run('bash',['-c',guard],{env:{...process.env,VIRTUFOLD_REQUESTED_SOURCE:value}});
 for(const value of ['main','v0.3.8-beta.3','a'.repeat(39),'a'.repeat(64)+';echo unsafe'])await assert.rejects(run('bash',['-c',guard],{env:{...process.env,VIRTUFOLD_REQUESTED_SOURCE:value}}));
 assert.equal((text.match(/VIRTUFOLD_REQUESTED_SOURCE: \$\{\{ inputs.source_sha \|\| github.sha \}\}/g)||[]).length,2);
 assert(text.includes('GITHUB_SHA="$VIRTUFOLD_SOURCE_REVISION" node scripts/build-evidence.mjs'));
});
