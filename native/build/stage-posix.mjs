import assert from 'node:assert/strict';
import {mkdir,copyFile,cp,chmod,stat} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {recordPosixRuntime} from '../../apps/desktop/scripts/posix-runtime.mjs';
assert.ok(['linux','darwin'].includes(process.platform));
const [prefix,destination,source,archive]=process.argv.slice(2).map(value=>path.resolve(value));
await mkdir(destination,{recursive:false});
for(const name of ['qemu-system-x86_64','qemu-img']){const from=path.join(prefix,'bin',name);assert.match((await promisify(execFile)(from,['--version'])).stdout,/version 11\.2\.0/);await copyFile(from,path.join(destination,name));await chmod(path.join(destination,name),0o755);}
await cp(path.join(prefix,'share/qemu'),path.join(destination,'share'),{recursive:true,dereference:true});await copyFile(path.join(source,'COPYING'),path.join(destination,'COPYING'));
assert.ok((await stat(archive)).isFile());await mkdir(path.join(destination,'sources'));await copyFile(archive,path.join(destination,'sources/qemu-11.2.0.tar.xz'));
const manifest=await recordPosixRuntime(destination);console.log(JSON.stringify({destination,files:Object.keys(manifest.files).length,platform:manifest.platform,qemuVersion:manifest.qemuVersion}));
