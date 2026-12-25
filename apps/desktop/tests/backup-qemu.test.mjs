import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {directBackups} from '../scripts/direct-backups.mjs';
const binary=process.env.VIRTUFOLD_TEST_QEMU_IMG||(process.platform==='linux'?'/usr/bin/qemu-img':''),available=binary&&await access(binary).then(()=>true,()=>false),exec=promisify(execFile);
test('real qcow2 round-trip survives source loss, retains guest sectors and rejects a backing chain',{skip:available?false:'Install qemu-img or set VIRTUFOLD_TEST_QEMU_IMG for real disk-format acceptance',timeout:60000},async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-qcow-backup-'));t.after(()=>rm(root,{recursive:true,force:true}));const home=path.join(root,'VMs');await mkdir(home);const id='12345678-1234-4321-8765-123456789abc',dir=path.join(home,id);await mkdir(dir);
 const profile={id,name:'RealDisk',cpu:1,ram:512,size:1,network:'Offline',ownedDisks:[],accelerator:'tcg',bytes:0,media:false,guestProfile:'linux-bios',hardware:{version:1,controller:'virtio',display:'VGA',bootOrder:'c',nics:[],disks:[],externalDisks:[]}};
 await writeFile(path.join(dir,'machine.json'),JSON.stringify(profile));const raw=path.join(root,'guest-sectors.raw');await writeFile(raw,Buffer.alloc(4096,0xa5));const disk=path.join(dir,'disk.qcow2');await exec(binary,['convert','-f','raw','-O','qcow2',raw,disk]);await exec(binary,['resize',disk,'1G']);
 let rows=[{...profile,state:'shut off',managed:true}];const options={qemuImg:binary,list:async()=>rows,capacity:async()=>{}},bundle=path.join(root,'backup');await directBackups(home,'backup-create',id,{destination:bundle},options);await exec(binary,['compare','-f','qcow2','-F','qcow2',disk,path.join(bundle,'files/disk.qcow2')]);await rm(dir,{recursive:true});rows=[];
 await directBackups(home,'backup-restore',null,{bundle},options);assert.equal(JSON.parse(await readFile(path.join(dir,'machine.json'),'utf8')).id,id);await exec(binary,['compare','-f','qcow2','-F','qcow2',path.join(bundle,'files/disk.qcow2'),disk]);
 await rm(disk);await exec(binary,['create','-f','qcow2','-F','qcow2','-b',path.join(bundle,'files/disk.qcow2'),disk]);rows=[{...profile,state:'shut off',managed:true}];await assert.rejects(directBackups(home,'backup-create',id,{destination:path.join(root,'refused-chain')},options),/without backing chains/);
});
