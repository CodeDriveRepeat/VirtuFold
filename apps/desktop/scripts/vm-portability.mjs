// Standalone disk exports deliberately exclude firmware, TPM and VM configuration.
import {lstat,open,link,unlink,realpath} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
export async function exportVmDisk({source,destination,format='qcow2',inspect,convert,compare}){
 if(!['qcow2','raw'].includes(format)||typeof source!=='string'||typeof destination!=='string'||!path.isAbsolute(source)||!path.isAbsolute(destination))throw Error('Choose absolute source and destination paths and qcow2 or raw format.');
 const stat=await lstat(source);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1)throw Error('Export source must be a regular disk file');
 const info=await inspect(source);if(info['backing-filename']||info['full-backing-filename']||info.encrypted||info['format-specific']?.data?.['data-file']||info['format-specific']?.data?.encrypt||info.snapshots?.length)throw Error('Export requires an unencrypted standalone disk without snapshots or backing files.');
 if(!Number.isSafeInteger(info['virtual-size'])||info['virtual-size']<=0)throw Error('Invalid disk size');
 const parent=await realpath(path.dirname(destination)),target=path.join(parent,path.basename(destination));if(await realpath(source)===target)throw Error('Export cannot replace its source');
 try{await lstat(target);throw Error('Export destination already exists');}catch(e){if(e.code!=='ENOENT')throw e;}
 const staging=path.join(parent,'.vm-export-'+randomUUID());
 try{const handle=await open(staging,'wx',0o600);await handle.close();await convert(source,staging,format);const staged=await lstat(staging);if(!staged.isFile()||staged.isSymbolicLink()||staged.nlink!==1)throw Error('Invalid export staging file');const output=await inspect(staging);if(output.format!==format||output['virtual-size']!==info['virtual-size']||output['backing-filename']||output.encrypted||output['format-specific']?.data?.['data-file']||output['format-specific']?.data?.encrypt)throw Error('Export verification failed');await compare(source,staging);const after=await lstat(source);if(after.dev!==stat.dev||after.ino!==stat.ino||after.size!==stat.size||after.mtimeMs!==stat.mtimeMs||after.isSymbolicLink()||after.nlink!==1)throw Error('Source disk changed during export');const fd=await open(staging,'r+');try{await fd.sync();}finally{await fd.close();}await link(staging,target);return {destination:target,format,virtualBytes:info['virtual-size'],verified:true};}finally{await unlink(staging).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
