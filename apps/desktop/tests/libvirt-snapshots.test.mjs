import test from 'node:test';
import assert from 'node:assert/strict';
import {libvirtSnapshots} from '../scripts/libvirt-snapshots.mjs';
const vm='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',snapshot='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
test('libvirt snapshots validate owned offline state and invoke native atomic creation/restore/delete',async()=>{
 const calls=[],row={id:vm,disk:'/pool/disk.qcow2',state:'shut off'};
 let disk='<disk device="disk"><source file="/pool/disk.qcow2"/></disk>',state='shutoff',owner=vm;
 const vir=async(...args)=>{calls.push(args);if(args[0]==='dumpxml')return '<domain>'+disk+'</domain>';if(args[0]==='snapshot-list')return snapshot+'\nforeign-name';if(args[0]==='snapshot-dumpxml')return `<domainsnapshot><state>${state}</state><description>Before</description><creationTime>1</creationTime><domain><uuid>${owner}</uuid>${disk}</domain></domainsnapshot>`;return '';};
 const check=async(paths,id,allowOwn)=>{assert.deepEqual(paths,[row.disk]);assert.equal(id,vm);assert.equal(allowOwn,true);};
 assert.equal((await libvirtSnapshots('snapshots',row,{},vir,check)).length,1);
 await libvirtSnapshots('snapshot-create',row,{name:'Before'},vir,check);assert.ok(calls.some(args=>args[0]==='snapshot-create-as'&&args.includes('--atomic')));
 await libvirtSnapshots('snapshot-restore',row,{snapshotId:snapshot},vir,check);assert.deepEqual(calls.at(-1),['snapshot-revert',vm,snapshot]);
 await libvirtSnapshots('snapshot-delete',row,{snapshotId:snapshot},vir,check);assert.deepEqual(calls.at(-1),['snapshot-delete',vm,snapshot]);
 await assert.rejects(libvirtSnapshots('snapshot-create',{...row,state:'running'},{name:'bad'},vir,check),/Shut down/);
 state='running';await assert.rejects(libvirtSnapshots('snapshot-restore',row,{snapshotId:snapshot},vir,check),/offline snapshot/);
 state='shutoff';owner='other';await assert.rejects(libvirtSnapshots('snapshot-restore',row,{snapshotId:snapshot},vir,check),/offline snapshot/);
 disk+='<tpm/>';await assert.rejects(libvirtSnapshots('snapshot-create',row,{name:'bad'},vir,check),/BIOS disk/);
});
