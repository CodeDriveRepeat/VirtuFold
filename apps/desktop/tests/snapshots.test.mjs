import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {directSnapshots} from '../scripts/snapshots.mjs';
async function fixture(t){const home=await mkdtemp(path.join(tmpdir(),'vf-snapshot-')),id=randomUUID(),dir=path.join(home,id),row={id,state:'shut off',hardware:{externalDisks:[],nics:[]}};t.after(()=>rm(home,{recursive:true,force:true}));await mkdir(dir);await writeFile(path.join(dir,'machine.json'),JSON.stringify({...row,name:'original'}));for(const name of ['disk.qcow2','uefi-vars.json','NVChip','tpm.json'])await writeFile(path.join(dir,name),'original '+name);await mkdir(path.join(dir,'tpm-state'));await writeFile(path.join(dir,'tpm-state','tpm2-00.permall'),'original TPM');return {home,dir,row};}
test('offline snapshot restores disk, configuration, firmware and both TPM layouts together',async t=>{
 const {home,dir,row}=await fixture(t),snapshot=await directSnapshots(home,row,'snapshot-create',{name:'Before updates'});
 await writeFile(path.join(dir,'disk.qcow2'),'changed');await writeFile(path.join(dir,'NVChip'),'changed TPM');await writeFile(path.join(dir,'uefi-vars.json'),'changed firmware');await writeFile(path.join(dir,'tpm-state','tpm2-00.permall'),'changed TPM');
 assert.equal((await directSnapshots(home,row,'snapshots'))[0].name,'Before updates');
 await directSnapshots(home,row,'snapshot-restore',{snapshotId:snapshot.id});
 for(const name of ['disk.qcow2','uefi-vars.json','NVChip','tpm.json'])assert.equal(await readFile(path.join(dir,name),'utf8'),'original '+name);
 assert.equal(await readFile(path.join(dir,'tpm-state','tpm2-00.permall'),'utf8'),'original TPM');
 await directSnapshots(home,row,'snapshot-delete',{snapshotId:snapshot.id});assert.deepEqual(await directSnapshots(home,row,'snapshots'),[]);assert.equal((await readdir(home)).some(n=>n.startsWith('.restore-')),false);
});
test('busy VMs, independent resources, invalid IDs and symlinks cannot enter snapshots',async t=>{
 const {home,dir,row}=await fixture(t);
 await assert.rejects(directSnapshots(home,{...row,state:'running'},'snapshot-create',{name:'bad'}),/Shut down/);
 await assert.rejects(directSnapshots(home,{...row,hardware:{externalDisks:[randomUUID()],nics:[]}},'snapshot-create',{name:'bad'}),/Detach independent/);
 await mkdir(path.join(dir,'running.lock'));await assert.rejects(directSnapshots(home,row,'snapshot-create',{name:'bad'}),/busy/);await rm(path.join(dir,'running.lock'),{recursive:true});
 await assert.rejects(directSnapshots(home,row,'snapshot-restore',{snapshotId:'../escape'}),/identity/);
 await symlink(path.join(dir,'NVChip'),path.join(dir,'link'));await assert.rejects(directSnapshots(home,row,'snapshot-create',{name:'bad'}),/link or special/);
 assert.deepEqual(await directSnapshots(home,row,'snapshots'),[]);assert.equal((await readdir(dir)).includes('running.lock'),false);
});
test('interrupted restore journal blocks further operations',async t=>{const {home,row}=await fixture(t);await writeFile(path.join(home,'.restore-'+row.id+'.json'),'{}');await assert.rejects(directSnapshots(home,row,'snapshot-create',{name:'bad'}),/interrupted restore/);});
