import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {assertPackageMaintenanceIdle} from '../scripts/package-maintenance.mjs';
test('Linux startup refuses complete, incomplete and linked package-maintenance markers',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-package-marker-')),gate=path.join(root,'maintenance');
 try{
  await assertPackageMaintenanceIdle({platform:'linux',gate});
  await mkdir(gate);
  await assert.rejects(assertPackageMaintenanceIdle({platform:'linux',gate}),/package installation or removal/);
  await writeFile(path.join(gate,'owner.json'),'{}');
  await assert.rejects(assertPackageMaintenanceIdle({platform:'linux',gate}),/package installation or removal/);
  await assertPackageMaintenanceIdle({platform:'win32',gate});
  await rm(gate,{recursive:true});
  if(process.platform!=='win32'){
   await symlink(path.join(root,'missing'),gate);
   await assert.rejects(assertPackageMaintenanceIdle({platform:'linux',gate}),/package installation or removal/);
   await rm(gate);
  }
  await assertPackageMaintenanceIdle({platform:'linux',gate});
 }finally{await rm(root,{recursive:true,force:true});}
});
