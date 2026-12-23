import {randomUUID} from 'node:crypto';
import {xmlDocument} from './vm-import.mjs';
import {operationError} from './capabilities.mjs';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const nodes=(node,name)=>Array.from(node.getElementsByTagName(name));
export async function libvirtSnapshots(action,row,data,vir,storageCheck){
 const validateDomain=xml=>{
  const disks=nodes(xml,'disk').filter(n=>n.getAttribute('device')==='disk');
  if(disks.length!==1||nodes(disks[0],'source')[0]?.getAttribute('file')!==row.disk||nodes(xml,'tpm').length||nodes(xml,'nvram').length||nodes(xml,'loader').length||nodes(xml,'os').some(n=>n.getAttribute('firmware')==='efi'))throw operationError('unsupported','Libvirt snapshots currently require one managed BIOS disk without TPM or NVRAM.');
 };
 validateDomain(xmlDocument(await vir('dumpxml',row.id,'--inactive')));
 await storageCheck([row.disk],row.id,true);
 const inspect=async id=>{
  const doc=xmlDocument(await vir('snapshot-dumpxml',row.id,id));
  if(nodes(doc,'state')[0]?.textContent!=='shutoff'||nodes(doc,'uuid')[0]?.textContent!==row.id)throw Error('Snapshot is not an offline snapshot of this VM.');
  validateDomain(doc);
  return {id,name:nodes(doc,'description')[0]?.textContent||id,createdAt:new Date(Number(nodes(doc,'creationTime')[0]?.textContent)*1000).toISOString()};
 };
 if(action==='snapshots')return Promise.all((await vir('snapshot-list',row.id,'--name')).split('\n').filter(id=>uuid.test(id)).map(inspect));
 if(row.state!=='shut off')throw operationError('conflict','Shut down the VM before changing snapshots.');
 if(action==='snapshot-create'){
  if(typeof data.name!=='string'||!data.name.trim()||data.name.length>100)throw Error('Enter a snapshot name of 1–100 characters.');
  const id=randomUUID();await vir('snapshot-create-as',row.id,id,'--description',data.name.trim(),'--atomic');return inspect(id);
 }
 if(!uuid.test(data.snapshotId))throw Error('Invalid snapshot identity');
 await inspect(data.snapshotId);
 if(action==='snapshot-restore')await vir('snapshot-revert',row.id,data.snapshotId);
 else if(action==='snapshot-delete')await vir('snapshot-delete',row.id,data.snapshotId);
 else throw Error('Unsupported snapshot operation');
 return {accepted:true};
}
