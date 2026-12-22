import assert from 'node:assert/strict';
import {mkdtemp,rmdir,access,readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {nativeTpmStatus,provisionTpm,checkTpmState,removeTpm} from '../../apps/desktop/scripts/tpm.mjs';
import {startSwtpm} from '../../apps/desktop/scripts/swtpm.mjs';
assert.equal(process.platform,'linux');assert.notEqual(process.getuid(),0);
const dir=await mkdtemp('/tmp/vf-posix-tpm-'),id=randomUUID();let emulator;
try{
 const status=await nativeTpmStatus('/usr/bin','/usr/bin/qemu-system-x86_64');assert.equal(status.available,true,status.reason);
 await provisionTpm(dir,id,status);await checkTpmState(dir,id);await provisionTpm(dir,id,status);
 const before=await readFile(path.join(dir,'tpm-state/tpm2-00.permall'));
 emulator=await startSwtpm(dir,id,'/usr/bin','/usr/bin/qemu-system-x86_64');await access(emulator.socket);
 await assert.rejects(startSwtpm(dir,id,'/usr/bin','/usr/bin/qemu-system-x86_64'),/EEXIST/);
 await emulator.close();emulator=null;await checkTpmState(dir,id);assert.ok(before.length);
 emulator=await startSwtpm(dir,id,'/usr/bin','/usr/bin/qemu-system-x86_64');await emulator.close();emulator=null;
 console.log('PASS native Linux swtpm: explicit provisioning, concurrent-use rejection, persistent restart and cleanup');
}finally{await emulator?.close();await removeTpm(dir,id);await rmdir(dir);}
