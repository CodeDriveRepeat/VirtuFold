// Preloaded only by the HTTP scheduling test; no host command is executed.
import os from 'node:os';
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {promisify} from 'node:util';
import {appendFile,access,readFile} from 'node:fs/promises';
import contracts from '../../scripts/capabilities.json' with {type:'json'};
const root=process.env.VIRTUFOLD_TEST_HOST;
if(!root)throw Error('Disposable host fixture directory required');
os.homedir=()=>root;
const id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
async function waitFor(name){
 for(let attempt=0;attempt<1000;attempt++){
  try{await access(root+'/'+name);return}catch(error){if(error.code!=='ENOENT')throw error}
  await new Promise(resolve=>setTimeout(resolve,10));
 }
 throw Error('Test did not release '+name);
}
async function execute(binary,args){
 if(binary==='/usr/bin/python3'){
  const action=args[1];
  await appendFile(root+'/events',JSON.stringify({command:'host',action})+'\n');
  if(action==='attach')await waitFor('release-attach');
  if(action==='remove-disk')throw Object.assign(Error('Disk is in use'),{stderr:JSON.stringify({outcome:'conflict',error:'Disk is in use'})});
  if(action==='storage-check')return 'true';
  if(action==='inventory')return JSON.stringify({capabilities:contracts.libvirt,machines:[],networks:[],volumes:[],disks:[],nics:[]});
  return 'true';
 }
 if(binary!=='/usr/bin/virsh')throw Error('Unexpected host command in test');
 const [command,arg]=args.slice(2);
 await appendFile(root+'/events',JSON.stringify({command,arg})+'\n');
 if(command==='pool-info')return 'Capacity: 1099511627776\nAvailable: 1099511627776';
 if(command==='dominfo')return 'Name: other-vm\nState: running\nCPU(s): 1\nMax memory: 524288 KiB';
 if(command==='list')return args.includes('--uuid')?id:'other-vm';
 if(command==='net-list')return args.includes('--uuid')?'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':'test-network';
 if(command==='net-name')return 'test-network';
 if(command==='vol-path')return '/test-pool/'+arg;
 if(command==='vol-upload'){await waitFor('release');return '';}
 if(command==='define'){
  const xml=await readFile(arg,'utf8');
  if(!xml.includes("network='test-network'"))throw Error('Expected stable network ID resolution');
 }
 if(command==='domname')return 'other-vm';
 if(command==='domstate')return 'running';
 return '';
}
const fake=()=>{throw Error('Only promisified fixture commands are supported')};
fake[promisify.custom]=async(binary,args)=>({stdout:await execute(binary,args),stderr:''});
childProcess.execFile=fake;
syncBuiltinESMExports();
