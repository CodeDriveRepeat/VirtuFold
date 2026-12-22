import {operationError} from './capabilities.mjs';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {createInterface} from 'node:readline';

export function candidates(platform=process.platform,arch=process.arch){
 return [...(arch==='x64'?{linux:['kvm'],win32:['whpx'],darwin:['hvf']}[platform]||[]:[]),'tcg'];
}
async function initialize(binary,id,firmware){
 return new Promise((resolve,reject)=>{
  const child=spawn(binary,[...firmware,'-machine','q35','-accel',id,'-m','64','-S','-display','none','-nodefaults','-nic','none','-qmp','stdio'],{windowsHide:true});
  let stderr='',ready=false,failed;
  const timer=setTimeout(()=>{failed=Error('Accelerator initialization timed out');child.kill()},10000);
  child.stderr.on('data',data=>{stderr=(stderr+data).slice(-2048)});
  child.stdin.on('error',()=>{});
  child.once('error',e=>{failed=e});
  createInterface({input:child.stdout}).on('line',line=>{
   try{
    const msg=JSON.parse(line);
    if(msg.QMP)child.stdin.write(JSON.stringify({execute:'qmp_capabilities',id:1})+'\n');
    if(msg.id===1 && 'return' in msg){ready=true;child.stdin.write(JSON.stringify({execute:'quit',id:2})+'\n')}
   }catch{}
  });
  child.once('close',()=>{clearTimeout(timer);if(ready&&!failed)resolve();else reject(failed||Error(stderr.trim()||'QEMU could not initialize'))});
 });
}
const whpxHelp='Enable CPU virtualization (Intel VT-x / AMD-V) in UEFI, then enable Windows Hypervisor Platform in Turn Windows features on or off and restart Windows. WHPX also requires a compatible x64 host and QEMU build.';
const unavailable=(id,reason)=>({id,available:false,reason:(reason||'QEMU initialization failed')+(id==='whpx'?' '+whpxHelp:'')});
export async function probeAccelerators(binary,firmware=[],options={}){
 const run=options.run||promisify(execFile), check=options.initialize||initialize;
 const ids=candidates(options.platform,options.arch);
 let supported;
 try{supported=(await run(binary,['-accel','help'],{timeout:10000,maxBuffer:16384,windowsHide:true})).stdout.split(/\s+/)}
 catch(error){return ids.map(id=>unavailable(id,error.message))}
 return Promise.all(ids.map(async id=>{
  if(!supported.includes(id))return unavailable(id,'This QEMU build does not include this accelerator.');
  try{await check(binary,id,firmware);return {id,available:true,reason:id==='tcg'?'Software emulation; slower than hardware acceleration':id==='whpx'?'Windows Hypervisor Platform initialized successfully. Hardware acceleration is available.':'Hardware acceleration initialized successfully.'}}
  catch(error){return unavailable(id,error.message)}
 }));
}
export async function requireAccelerator(binary,id,firmware=[]){
 if(!candidates().includes(id))throw operationError('unsupported','Choose a supported accelerator explicitly');
 const selected=(await probeAccelerators(binary,firmware)).find(row=>row.id===id);
 if(!selected?.available)throw operationError('unsupported',selected?.reason||'Accelerator unavailable');
 return id;
}
