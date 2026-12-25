// Stable entry point supplied by the installer. Versioned candidates never
// replace this running Node executable or mutate OS package-owned application files.
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {installedApplication,rollbackApplication,checkApplicationHealth} from './update-management.mjs';
import {selectedBackend} from './backend.mjs';
import {reportStartupError} from './startup-error.mjs';
import {assertInstallerLaunchAllowed} from './windows-installer-state.mjs';
import {assertPackageMaintenanceIdle} from './package-maintenance.mjs';
const base=fileURLToPath(new URL('../',import.meta.url));
async function launch(root){
 const child=spawn(path.join(root,process.platform==='win32'?'node.exe':'node'),[path.join(root,'scripts/serve.mjs'),...process.argv.slice(2)],{cwd:root,windowsHide:true,stdio:'inherit',env:{...process.env,VIRTUFOLD_INSTALLED_BASE:base,PYTHONDONTWRITEBYTECODE:'1'}});
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>child.kill(signal));
 return (await once(child,'close'))[0]??1;
}
try{
 if(process.platform==='win32')await assertInstallerLaunchAllowed(base);
 await assertPackageMaintenanceIdle();
 const rollback=()=>rollbackApplication({base,checkHealth:root=>checkApplicationHealth(root,{backend:selectedBackend()})});
 let active;
 try{active=await installedApplication({base});}
 catch(error){if(error.code==='ERR_VIRTUFOLD_INSTALLED_BASE')throw error;console.error('Managed application validation failed; checking the retained previous version. '+error.message);await rollback();active=await installedApplication({base});}
 let code=await launch(active);
 if(code!==0&&active!==base&&!process.argv.includes('--quit')){
  console.error('The managed application failed to launch. Checking the retained previous application before rollback.');
  await rollback();code=await launch(await installedApplication({base}));
 }
 process.exitCode=code;
}catch(error){await reportStartupError(error);process.exitCode=1;}
