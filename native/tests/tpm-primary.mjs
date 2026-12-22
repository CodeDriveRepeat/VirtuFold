// Normal TPM storage-primary creation through the pinned native library.
// Disposable software state only; never connects to the host's physical TPM.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {nativeTpmStatus,provisionTpm} from '../../apps/desktop/scripts/tpm.mjs';
import {storagePrimaryCommand,storagePrimaryPublic} from './tpm-commands.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),runtime=path.join(root,'.native-build/tpm-build/Release');
process.env.PATH=path.join(root,'.native-build/msys64/ucrt64/bin')+path.delimiter+process.env.PATH;
const binary=path.join(root,'.native-build/qemu-11.2-build/qemu-system-x86_64.exe');
const evidence=path.join(root,'apps/desktop/test-evidence','tpm-primary-'+randomUUID());await mkdir(evidence);
await provisionTpm(evidence,randomUUID(),await nativeTpmStatus(runtime,binary));
const command=storagePrimaryCommand();
const {stdout}=await promisify(execFile)(path.join(runtime,'virtufold-tpm-tool.exe'),['--command',command.toString('hex')],{cwd:evidence,windowsHide:true,timeout:90000,maxBuffer:65536});
assert.match(stdout.trim(),/^[a-f0-9]+$/);const response=Buffer.from(stdout.trim(),'hex');
assert.equal(response.readUInt32BE(6),0,'TPM2_CreatePrimary must succeed');storagePrimaryPublic(response);
const result={evidence,storagePrimaryCreated:true,scope:'Native library functional API check; Windows readiness and guest acceptance remain separate'};
await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
