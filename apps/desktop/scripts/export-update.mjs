// Export only an already assembled local package payload; no network access.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {manifestName,fileDigest,verifyUpdateBundle} from './update-manifest.mjs';
const root=path.resolve(process.argv[2]||''),archive=path.resolve(process.argv[3]||'');
if(archive===root||archive.startsWith(root+path.sep))throw Error('Update archive must be outside the payload');
const sha256=await fileDigest(path.join(root,manifestName));await verifyUpdateBundle(root,sha256);
await promisify(execFile)(process.platform==='win32'?'tar.exe':'tar',['-czf',archive,'-C',root,'.'],{timeout:600000,maxBuffer:16384,windowsHide:true});
await writeFile(archive+'.manifest-sha256',sha256+'\n');console.log('Exported local update bundle: '+archive);
