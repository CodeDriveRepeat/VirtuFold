import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,lstat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {prepareTerminal} from '../scripts/prepare-terminal.mjs';
test('macOS preparation repairs the published helper execute bits and fails if missing',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-helper-'));
 try{await assert.rejects(prepareTerminal(root,'darwin','arm64'),/native node-pty/);const dir=path.join(root,'node_modules/node-pty/prebuilds/darwin-arm64');await mkdir(dir,{recursive:true});const file=path.join(dir,'spawn-helper');await writeFile(file,'fixture',{mode:0o664});await prepareTerminal(root,'darwin','arm64');assert.equal((await lstat(file)).mode&0o777,0o755);await prepareTerminal(root,'darwin','arm64');assert.equal((await lstat(file)).mode&0o777,0o755);}finally{await rm(root,{recursive:true,force:true});}
});
