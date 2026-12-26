// Original lifecycle transactions authored for both desktop products.
// Caller holds registry/capacity and stopped-VM ownership leases.
import {mkdir,lstat,readFile,writeFile,rename,unlink,rm,open} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {promisify} from 'node:util';
import {randomUUID,createHash} from 'node:crypto';
import path from 'node:path';
const execute=promisify(execFile),GiB=1024**3,uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const hash=value=>createHash('sha256').update(value).digest('hex');
const journalName='disk-growth.json';
async function exists(file){try{return await lstat(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}}
async function regular(file){const info=await lstat(file);if(!info.isFile()||info.isSymbolicLink()||info.nlink!==1)throw Error('VM lifecycle files must be regular owned files.');return info;}
async function sync(file){const handle=await open(file,'r+');try{await handle.sync();}finally{await handle.close();}}
async function syncDirectory(directory){let handle;try{handle=await open(directory,'r');await handle.sync();}catch(error){if(process.platform!=='win32'||!['EPERM','EACCES','EISDIR','EINVAL'].includes(error.code))throw error;}finally{await handle?.close();}}
async function move(from,to){await rename(from,to);await syncDirectory(path.dirname(to));}
async function atomic(file,value){const stage=file+'.'+randomUUID()+'.tmp';try{await writeFile(stage,value,{flag:'wx',mode:0o600});await sync(stage);await move(stage,file);}finally{await unlink(stage).catch(error=>{if(error.code!=='ENOENT')throw error;});}}
const fileIdentity=stat=>({device:String(stat.dev),inode:String(stat.ino),created:String(stat.birthtimeNs)});
// NTFS may tunnel the old destination's creation time onto a renamed file.
// Volume/file index survives our moves; creation time is extra evidence on POSIX.
const sameIdentity=(a,b)=>a&&b&&['device','inode'].every(key=>a[key]===b[key])&&(process.platform==='win32'||a.created===b.created);
const validDiskRecord=record=>record&&Number.isSafeInteger(record.bytes)&&record.bytes>=0&&/^[a-f0-9]{64}$/.test(record.sha256??'')&&record.identity&&['device','inode','created'].every(key=>typeof record.identity[key]==='string'&&/^\d+$/.test(record.identity[key]))&&record.identity.inode!=='0';
async function diskRecord(file){
 await regular(file);const before=await lstat(file,{bigint:true});if(before.ino===0n||before.size>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Disk ownership identity is unavailable; preserve recovery files.');const hash=createHash('sha256');for await(const bytes of createReadStream(file))hash.update(bytes);const after=await lstat(file,{bigint:true});
 if(!sameIdentity(fileIdentity(before),fileIdentity(after))||before.size!==after.size||before.mtimeNs!==after.mtimeNs||after.nlink!==1n||after.isSymbolicLink())throw Error('Disk changed during ownership verification; preserve recovery files.');return {identity:fileIdentity(before),bytes:Number(before.size),sha256:hash.digest('hex')};
}
async function requireDiskRecord(file,expected){const actual=await diskRecord(file);if(!validDiskRecord(expected)||!sameIdentity(actual.identity,expected.identity)||actual.bytes!==expected.bytes||actual.sha256!==expected.sha256)throw Error('Disk identity or contents changed; preserve all growth recovery files.');}
export async function standaloneDisk(file,binary,{run=execute,size}={}){
 await regular(file);const {stdout}=await run(binary,['info','--output=json','-f','qcow2',file],{windowsHide:true,timeout:30000,maxBuffer:1048576});const info=JSON.parse(stdout);
 if(info.format!=='qcow2'||info['backing-filename']||info['full-backing-filename']||info.encrypted||info['format-specific']?.data?.encrypt||info['format-specific']?.data?.['data-file']||info['format-specific']?.data?.corrupt||info['format-specific']?.data?.['dirty-flag']||info.snapshots?.length||!Number.isSafeInteger(info['virtual-size'])||info['virtual-size']<GiB||size!==undefined&&info['virtual-size']!==size*GiB)throw Error('Use a standalone unencrypted QCOW2 system disk without internal snapshots, matching its recorded capacity.');
 await run(binary,['check','-f','qcow2',file],{windowsHide:true,timeout:1800000,maxBuffer:65536});return info;
}
export function lifecycleProfile(row,{clone=false,generalized=false}={}){
 if(!row?.managed||row.error||row.state!=='shut off')throw Error('Shut down an owned VM with resolved ownership first.');
 if(row.serviceOwner||row.managedService||row.ownerService||/^hp-(postgres|catalog|images|stack|pod|app|cluster|files)-/.test(row.name??''))throw Error('Service-owned VMs must be managed through their owning workflow.');
 if(row.hardware?.tpm==='tpm-crb'||row.firmwareConfig||row.guestProfile!=='linux-bios')throw Error('This workflow currently supports BIOS VMs without TPM or persistent UEFI state.');
 if(row.hardware?.externalDisks?.length||row.hardware?.nics?.some(nic=>nic.resourceId)||row.ownedDisks?.length||row.hardware?.disks?.length)throw Error('Detach independent resources and additional disks before this system-disk workflow.');
 if(clone&&row.provisioning)throw Error('Cloud-provisioned VMs must be created from a new definition; their static addresses and SSH identity cannot be cloned.');
 if(clone&&generalized!==true)throw Error('Confirm the guest was generalized: operating-system, host and SSH identities are copied and must be reset before cloning.');
}
export async function cloneStoppedVm({home,row,name,generalized,binary,run=execute,checkpoint=async()=>{}}){
 lifecycleProfile(row,{clone:true,generalized});if(typeof name!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(name))throw Error('Use a VM name of 1–63 characters, starting with a letter, then letters, digits, underscores or hyphens.');
 const source=path.join(home,row.id),id=randomUUID(),stage=path.join(home,'.creating-'+id),destination=path.join(home,id);await standaloneDisk(path.join(source,'disk.qcow2'),binary,{run,size:row.size});
 const before=await regular(path.join(source,'disk.qcow2'));await mkdir(stage,{mode:0o700});let committed=false;
 try{
  await run(binary,['convert','-f','qcow2','-O','qcow2',path.join(source,'disk.qcow2'),path.join(stage,'disk.qcow2')],{windowsHide:true,timeout:1800000,maxBuffer:65536});await standaloneDisk(path.join(stage,'disk.qcow2'),binary,{run,size:row.size});
  const after=await regular(path.join(source,'disk.qcow2'));if(after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ino!==before.ino)throw Error('Source disk changed during cloning; no clone adopted.');
  const hardware={...row.hardware,nics:row.hardware.nics.map(nic=>{const nicId=randomUUID(),bytes=Buffer.from(hash(id+nicId).slice(0,10),'hex');return {id:nicId,model:nic.model,network:'Offline',mac:'52:'+Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join(':')};}),bootOrder:'c'};
  const profile={id,name,cpu:row.cpu,ram:row.ram,size:row.size,network:'Offline',ownedDisks:[],accelerator:row.accelerator,bytes:0,media:false,guestProfile:'linux-bios',hardware,rdpPort:null};
  await atomic(path.join(stage,'machine.json'),JSON.stringify(profile));await sync(path.join(stage,'disk.qcow2'));await syncDirectory(stage);await checkpoint('prepared');await move(stage,destination);committed=true;return {id,network:'Offline',guestIdentityResetRequired:true};
 }finally{if(!committed)await rm(stage,{recursive:true,force:true});}
}
export async function recoverDiskGrowth({directory,binary,run=execute}){
 const file=path.join(directory,journalName),stat=await exists(file);if(!stat)return false;if(!stat.isFile()||stat.isSymbolicLink()||stat.size>1048576)throw Error('Unknown disk growth journal; preserve files for recovery.');
 const state=JSON.parse(await readFile(file,'utf8'));if(state.version!==2||!uuid.test(state.id??'')||!validDiskRecord(state.source)||!validDiskRecord(state.staged)||!Number.isInteger(state.oldSize)||!Number.isInteger(state.size)||state.oldSize<1||state.size<=state.oldSize||typeof state.before!=='string'||typeof state.after!=='string')throw Error('Invalid disk growth journal; preserve files for recovery.');
 const current=await readFile(path.join(directory,'machine.json'),'utf8');if(current!==state.before&&current!==state.after)throw Error('VM configuration changed during disk growth; preserve recovery files.');
 const disk=path.join(directory,'disk.qcow2'),prior=path.join(directory,'.growth-'+state.id+'.previous'),stage=path.join(directory,'.growth-'+state.id+'.qcow2');
 if(current===state.after){await requireDiskRecord(disk,state.staged);await standaloneDisk(disk,binary,{run,size:state.size});if(await exists(prior)){await requireDiskRecord(prior,state.source);await unlink(prior);}}
 else if(await exists(prior)){
  await requireDiskRecord(prior,state.source);await standaloneDisk(prior,binary,{run,size:state.oldSize});if(await exists(disk)){await requireDiskRecord(disk,state.staged);if(await exists(stage))throw Error('Ambiguous disk growth files; preserve recovery state.');await move(disk,stage);}await move(prior,disk);
 }else{await requireDiskRecord(disk,state.source);await standaloneDisk(disk,binary,{run,size:state.oldSize});}
 if(await exists(stage)){await requireDiskRecord(stage,state.staged);await unlink(stage);}await unlink(file);await syncDirectory(directory);return true;
}
export async function growStoppedVm({directory,row,size,binary,run=execute,checkpoint=async()=>{}}){
 lifecycleProfile(row);if(!Number.isInteger(size)||size<=row.size||size>512)throw Error('Choose a larger whole-GiB system disk capacity, up to 512 GiB.');
 const original=await readFile(path.join(directory,'machine.json'),'utf8'),profile=JSON.parse(original);if(profile.id!==row.id||profile.size!==row.size)throw Error('VM configuration changed; refresh before growing the disk.');
 const id=randomUUID(),disk=path.join(directory,'disk.qcow2'),stage=path.join(directory,'.growth-'+id+'.qcow2'),prior=path.join(directory,'.growth-'+id+'.previous'),file=path.join(directory,journalName);
 if(await exists(file))throw Error('Recover the previous disk growth before retrying.');await standaloneDisk(disk,binary,{run,size:row.size});const sourceBefore=await diskRecord(disk);let journaled=false;
 try{
  await run(binary,['convert','-f','qcow2','-O','qcow2',disk,stage],{windowsHide:true,timeout:1800000,maxBuffer:65536});await run(binary,['resize','-f','qcow2',stage,size+'G'],{windowsHide:true,timeout:1800000,maxBuffer:65536});await standaloneDisk(stage,binary,{run,size});await sync(stage);
  await requireDiskRecord(disk,sourceBefore);const staged=await diskRecord(stage);
  const state={version:2,id,oldSize:row.size,size,source:sourceBefore,staged,before:original,after:JSON.stringify({...profile,size})};await atomic(file,JSON.stringify(state));journaled=true;await checkpoint('prepared');await move(disk,prior);await checkpoint('retained');await move(stage,disk);await checkpoint('swapped');await atomic(path.join(directory,'machine.json'),state.after);await checkpoint('configured');await recoverDiskGrowth({directory,binary,run});return {accepted:true,size,filesystemResizeRequired:true};
 }catch(error){if(!journaled)await unlink(stage).catch(e=>{if(e.code!=='ENOENT')throw e;});throw error;}
}
export {journalName as diskGrowthJournal};
