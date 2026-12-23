import {lstat,chmod} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
export async function prepareTerminal(root=fileURLToPath(new URL('../',import.meta.url)),platform=process.platform,arch=process.arch){
 if(platform!=='darwin')return;
 let found=false;
 for(const folder of ['prebuilds/darwin-'+arch,'build/Release','build/Debug']){
  const helper=path.join(root,'node_modules/node-pty',folder,'spawn-helper');
  try{const info=await lstat(helper);if(!info.isFile())throw Error('Terminal spawn helper must be a regular file');await chmod(helper,0o755);found=true;}catch(error){if(error.code!=='ENOENT')throw error;}
 }
 if(!found)throw Error('Install the native node-pty macOS helper before building or starting VirtuFold.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)await prepareTerminal();
