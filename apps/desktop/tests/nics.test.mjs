import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {readNics,changeNics,withNicRegistry,validateNicReferences} from '../scripts/nics.mjs';
test('independent NIC identity survives editing and VM removal; attachments and unknown ownership block conflicting changes',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-nics-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const change=(action,data,vms=[])=>withNicRegistry(root,()=>changeNics(root,action,data,vms,[]));
 const nic=await change('nic',{name:'lan0',model:'e1000e',network:'Internet (NAT)'});
 const file=path.join(root,'nics.json'),metadata=JSON.parse(await readFile(file,'utf8'));metadata.extraMetadata='retain';metadata.items[0].extraMetadata='also retain';await writeFile(file,JSON.stringify(metadata));
 const entry={id:nic.id,resourceId:nic.id,mac:nic.mac,model:nic.model,network:nic.network},config={nics:[entry]};
 const vm={id:'vm-a',state:'shut off',hardware:config};
 await assert.rejects(change('nic',{nicId:nic.id,name:'bypass',model:'rtl8139',network:'Offline'},[vm]),/cannot select an existing/);
 assert.throws(()=>validateNicReferences({nics:[{...entry,resourceId:undefined}]},[nic],[],'vm-b'),/retain its resource reference/);
 validateNicReferences(config,await readNics(root),[vm],'vm-a');
 assert.throws(()=>validateNicReferences(config,[nic],[vm],'vm-b'),/another VM/);
 assert.throws(()=>validateNicReferences(config,[nic],[{id:'other',state:'unknown'}],'vm-a'),/unresolved/);
 assert.throws(()=>validateNicReferences({nics:[{...entry,mac:'52:54:00:00:00:00'}]},[nic],[],'vm-a'),/retain/);
 assert.throws(()=>validateNicReferences(config,[],[],'vm-a'),/missing/);
 for(const action of ['remove-nic','update-nic'])await assert.rejects(change(action,{nicId:nic.id},[vm]),/Detach/);
 await assert.rejects(change('remove-nic',{nicId:nic.id},[{state:'unknown'}]),/Unresolved/);
 const changed=await change('update-nic',{nicId:nic.id,name:'renamed',model:'rtl8139',network:'Offline'});
 assert.equal(changed.mac,nic.mac);assert.equal(changed.id,nic.id);
 assert.equal(changed.extraMetadata,'also retain');assert.equal(JSON.parse(await readFile(file,'utf8')).extraMetadata,'retain');
 assert.equal((await readNics(root))[0].name,'renamed');
 await assert.rejects(change('nic',{name:'renamed',model:'e1000e',network:'Offline'}),/unique/);
 await assert.rejects(change('nic',{name:'bad',model:'e1000e',network:'shared:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'}),/no longer exists/);
 await change('remove-nic',{nicId:nic.id});assert.deepEqual(await readNics(root),[]);
});
test('NIC changes reserve a cross-manager lock and preserve unknown registry versions',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'virtufold-nic-lock-'));t.after(()=>rm(root,{recursive:true,force:true}));
 let release;const held=withNicRegistry(root,()=>new Promise(resolve=>release=resolve));
 while(!release)await new Promise(resolve=>setTimeout(resolve,1));
 await assert.rejects(withNicRegistry(root,()=>assert.fail('must not enter')),error=>error.outcome==='conflict');release();await held;
 const file=path.join(root,'nics.json');await writeFile(file,'{"version":2,"items":[]}');await assert.rejects(readNics(root),/Unsupported/);assert.equal(await readFile(file,'utf8'),'{"version":2,"items":[]}');
});

test('legacy MAC identities are preserved while duplicate shared-LAN addresses are rejected',()=>{
 const network='shared:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',otherNetwork='shared:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 const nic={model:'e1000e',mac:'52:54:00:12:34:ab',network},config={nics:[nic]},before=structuredClone(config);
 const other={id:'other',state:'shut off',hardware:{nics:[{...nic,mac:nic.mac.toUpperCase()}]}};
 assert.throws(()=>validateNicReferences(config,[],[other],'current'),error=>error.outcome==='conflict'&&/Legacy VM addresses are preserved/.test(error.message));
 assert.deepEqual(config,before);
 assert.doesNotThrow(()=>validateNicReferences(config,[],[{...other,hardware:{nics:[{...nic,network:otherNetwork}]}}],'current'));
 assert.doesNotThrow(()=>validateNicReferences({nics:[{...nic,network:'Internet (NAT)'}]},[],[{...other,hardware:{nics:[{...nic,network:'Internet (NAT)'}]}}],'current'));
 assert.throws(()=>validateNicReferences({nics:[nic,{...nic}]},[],[],'current'),/distinct address/);
 assert.doesNotThrow(()=>validateNicReferences(config,[],[{...other,id:'current'}],'current'));
});
