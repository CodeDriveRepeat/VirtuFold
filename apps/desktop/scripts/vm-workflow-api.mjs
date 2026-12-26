import {hostDiagnostics} from './host-diagnostics.mjs';
import {createBackupScheduler} from './backup-schedules.mjs';
import {inspectVmBackup} from './vm-backups.mjs';
import {ubuntuLts} from './ubuntu-lts.mjs';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export function vmWorkflowApi({token,header,inventory,list,perform,directory,assertOrdinary=async()=>{},directBackend=true,discover=ubuntuLts,replay=(id,url,body,task)=>task()}){
 let busy=0;
 const backup=async(id,destination)=>{await assertOrdinary(id);busy++;try{return await perform('backup-create',id,{destination});}finally{busy--;}};
 const scheduler=createBackupScheduler({directory,listVms:async()=>{const rows=await list();return rows.filter(row=>row.managed!==false);},createBackup:backup,inspectBackup:inspectVmBackup});
 const fail=(status,message)=>({status,body:{error:message}});
 async function body(req,keys){let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>16384)throw Object.assign(Error('Request too large'),{httpStatus:413});}const data=JSON.parse(text||'{}');if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(key=>!keys.includes(key)))throw Error('Invalid VM workflow request');return data;}
 async function handle(req){
  // Match only origin-form API paths covered by the server's owner middleware.
  if(typeof req.url!=='string'||!req.url.startsWith('/api/'))return null;
  const url=new URL(req.url,'http://localhost'),pathname=url.pathname;
  const lifecycle=pathname.match(/^\/api\/persistent-vms\/([a-f0-9-]{36})\/(clone|resize|export-disk)$/),remove=pathname.match(/^\/api\/backup-schedules\/([a-f0-9-]{36})\/remove$/);
  if(!lifecycle&&!remove&&!['/api/host/diagnostics','/api/ubuntu-lts','/api/backup-schedules'].includes(pathname))return null;
  if(req.method!=='GET'&&req.headers[header]!==token)return fail(403,'Invalid owner session');
  if(pathname==='/api/host/diagnostics'){
   if(req.method!=='GET')return fail(405,'Unsupported method');
   const vmId=url.searchParams.get('vm')??undefined;if(vmId&&!uuid.test(vmId))return fail(400,'Invalid VM identity');
   let observed;try{observed=await inventory();}catch{observed={};}
   return {status:200,body:hostDiagnostics(observed,{platform:process.platform,vmId})};
  }
  if(pathname==='/api/ubuntu-lts'){if(req.method!=='GET')return fail(405,'Unsupported method');if(!directBackend)return fail(405,'Automated guest provisioning requires direct QEMU');return {status:200,body:await discover()};}
  if(!directBackend)return fail(405,'This VM workflow requires direct QEMU');
  if(pathname==='/api/backup-schedules'&&req.method==='GET')return {status:200,body:{schedules:await scheduler.list(),directory,running:busy>0}};
  if(req.method!=='POST')return fail(405,'Unsupported method');
  try{
   if(lifecycle){const [,id,action]=lifecycle;if(!uuid.test(id))return fail(400,'Invalid VM identity');await assertOrdinary(id);const data=await body(req,action==='clone'?['name','generalized']:action==='resize'?['size']:['destination','format']);return {status:200,body:await replay(req.headers[header.replace('-token','-request')],req.url,JSON.stringify(data),()=>perform(action,id,data))};}
   if(remove){if(!uuid.test(remove[1]))return fail(400,'Invalid VM identity');await body(req,[]);await scheduler.remove(remove[1]);return {status:200,body:{accepted:true}};}
   const data=await body(req,['vmId','intervalHours','retain']);if(!uuid.test(data.vmId??''))return fail(400,'Choose a VM');await assertOrdinary(data.vmId);const vm=(await list()).find(row=>row.id===data.vmId);if(!vm||vm.managed===false||vm.error)return fail(409,'Choose an owned VM with known state');await scheduler.configure(data);return {status:200,body:{schedules:await scheduler.list(),directory}};
  }catch(error){if(error.httpStatus)return fail(error.httpStatus,error.message);throw error;}
 }
 return {handle,scheduler,get busy(){return busy>0;}};
}
