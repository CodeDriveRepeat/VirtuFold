import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {homedir} from 'node:os';
import {updateStatus,applyApplicationUpdate,rollbackApplication,checkApplicationHealth} from './update-management.mjs';
import {withUpdateMaintenance,assertUpdateQuiescent} from './update-quiescence.mjs';
const [command,...args]=process.argv.slice(2),options={};
for(let index=0;index<args.length;index+=2){if(!['--candidate','--manifest-sha256','--base','--backend','--health-timeout-ms'].includes(args[index])||!args[index+1])throw Error('Unknown or incomplete update option');options[args[index].slice(2)]=args[index+1];}
if(options.backend&&!['direct','libvirt'].includes(options.backend))throw Error('Choose direct or libvirt backend');
const timeoutMs=Number(options['health-timeout-ms']??90000);if(!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>300000)throw Error('Health timeout must be between 1000 and 300000 milliseconds');
const base=options.base?path.resolve(options.base):fileURLToPath(new URL('../',import.meta.url)),home=homedir();
try{
 if(process.getuid?.()===0)throw Error('Run per-user managed updates as your desktop user, not root. Use the OS package manager for system package changes.');
 let result;
 const common={base,home,checkHealth:root=>checkApplicationHealth(root,{backend:options.backend,timeoutMs})};
 if(command==='prepare-package')result=await withUpdateMaintenance(home,()=>assertUpdateQuiescent(home,{backend:options.backend??(process.platform==='linux'?'libvirt':'direct'),stopIdleNetworks:true}));
 else if(command==='status')result=await updateStatus(common);
 else if(command==='apply'){
  if(!options.candidate||!options['manifest-sha256'])throw Error('apply requires --candidate LOCAL_DIRECTORY --manifest-sha256 EXPECTED_DIGEST');
  result=await applyApplicationUpdate({...common,candidate:path.resolve(options.candidate),expectedManifestSha256:options['manifest-sha256']});
 }else if(command==='rollback')result=await rollbackApplication(common);
 else throw Error('Usage: update-cli.mjs status | prepare-package [--backend direct|libvirt] | apply --candidate LOCAL_DIRECTORY --manifest-sha256 SHA256 [--backend direct|libvirt] | rollback');
 console.log(JSON.stringify(result,null,2));
}catch(error){console.error(error.message);process.exitCode=1;}
