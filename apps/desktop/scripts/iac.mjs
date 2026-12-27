import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {readFile,writeFile,readdir,lstat,mkdir,chmod,rename} from 'node:fs/promises';
import path from 'node:path';
import {terminalEnvironment,assertOrdinaryUser} from './cloud-shell.mjs';
import {operationError} from './capabilities.mjs';

const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const workspaceName=/^(network-only|network-vm|two-vm-lab|vm-with-devices)-[a-f0-9-]{36}$/;
async function load(file){try{const stat=await lstat(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>8*1024*1024)throw Error('Invalid operation record');return JSON.parse(await readFile(file,'utf8'));}catch(error){if(error.code==='ENOENT')return null;throw error;}}
async function save(file,value){const temporary=file+'.'+randomUUID()+'.tmp';await writeFile(temporary,JSON.stringify(value,null,2)+'\n',{mode:0o600,flag:'wx'});await rename(temporary,file);}
// Saved plans contain configuration and state. Keep the entire operation directory private.
export class Iac {
 active=new Map();
 constructor({root,toolRoot,origin,ownerKey,run}){Object.assign(this,{root,toolRoot,origin,ownerKey});this.run=run??this.execute;}
 get busy(){return this.active.size>0;}
 async directory(workspace){
  if(typeof workspace!=='string'||!(workspace===''||workspaceName.test(workspace)))throw Error('Invalid workspace');
  const cwd=path.join(this.root,workspace);
  for(const dir of [this.root,cwd]){const stat=await lstat(dir);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Workspace must be an ordinary directory');}
  const config=await lstat(path.join(cwd,'.virtufold-tofurc'));if(!config.isFile()||config.isSymbolicLink())throw Error('Open this workspace in the terminal first');
  return cwd;
 }
 async list(){
  let names;try{names=await readdir(this.root);}catch(error){if(error.code==='ENOENT')return [];throw error;}
  const workspaces=[];for(const name of ['',...names.filter(name=>workspaceName.test(name))]){try{await this.directory(name);workspaces.push({id:name,name:name||'Default workspace'});}catch{}}
  return workspaces;
 }
 async folder(cwd){const dir=path.join(cwd,'.virtufold-iac');await mkdir(dir,{mode:0o700,recursive:true});const stat=await lstat(dir);if(stat.isSymbolicLink()||!stat.isDirectory())throw Error('Invalid operation directory');await chmod(dir,0o700);return dir;}
 async status(workspace){const cwd=await this.directory(workspace),dir=await this.folder(cwd),job=this.active.get(workspace)??await load(path.join(dir,'latest.json'));if(job?.status==='running'&&!this.active.has(workspace)){job.status='interrupted';job.error='The manager stopped during this operation. Review state and inventory, then create a fresh plan. Do not force-unlock while another OpenTofu process is running.';await save(path.join(dir,'latest.json'),job);}return {workspace,job};}
 async fingerprint(cwd){
  const hash=createHash('sha256');let bytes=0;
  async function visit(dir){for(const name of (await readdir(dir)).sort()){if(['.terraform','.virtufold-iac','.git','node_modules'].includes(name))continue;const file=path.join(dir,name),stat=await lstat(file);if(stat.isSymbolicLink())throw Error('Automation workspaces must not contain symlinks');if(stat.isDirectory())await visit(file);else if(/\.(tf|tf\.json|tfvars|tfvars\.json)$/.test(name)||['.terraform.lock.hcl','.virtufold-tofurc'].includes(name)){bytes+=stat.size;if(bytes>16*1024*1024)throw Error('Configuration exceeds 16 MiB');hash.update(path.relative(cwd,file)+'\0');hash.update(await readFile(file));}}}
  await visit(cwd);return hash.digest('hex');
 }
 async start(workspace,action,planId){
  if(!['plan','destroy-plan','apply'].includes(action))throw Error('Choose plan, destroy-plan or apply');
  const cwd=await this.directory(workspace),dir=await this.folder(cwd);
  if(this.active.has(workspace))throw operationError('conflict','An OpenTofu operation is already running in this workspace');
  // Reserve synchronously before any more I/O; native state locking also covers terminal commands.
  const job={id:randomUUID(),action,status:'running',startedAt:new Date().toISOString(),log:''};this.active.set(workspace,job);
  try{
   let reviewed;
   if(action==='apply'){
    reviewed=await load(path.join(dir,'latest.json'));
    if(!uuid.test(planId??'')||reviewed?.id!==planId||reviewed.status!=='succeeded'||!['plan','destroy-plan'].includes(reviewed.action))throw Error('Create and review a successful plan before applying');
    if(await this.fingerprint(cwd)!==reviewed.fingerprint)throw Error('Configuration changed since this plan. Create a fresh plan');
    const planFile=path.join(dir,planId+'.plan'),stat=await lstat(planFile);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Invalid saved plan');const plan=await readFile(planFile);
    if(createHash('sha256').update(plan).digest('hex')!==reviewed.planHash)throw Error('Saved plan changed. Create a fresh plan');
   }
   await save(path.join(dir,'latest.json'),job);
   void this.perform(workspace,cwd,dir,job,reviewed).catch(error=>{job.status='failed';job.error='Could not persist operation status: '+error.message;});
   return {workspace,job};
  }catch(error){this.active.delete(workspace);throw error;}
 }
 async perform(workspace,cwd,dir,job,reviewed){
  let journal=Promise.resolve();const timer=setInterval(()=>{const snapshot=structuredClone(job);journal=journal.then(()=>save(path.join(dir,'latest.json'),snapshot)).catch(()=>{});},1000);timer.unref();
  try{
   const append=text=>{job.log=(job.log+text).split(this.ownerKey).join('[redacted]').slice(-1024*1024);};
   const run=(args,accept=[0])=>this.run(args,{cwd,append,accept});
   if(job.action==='apply')await run(['apply','-input=false','-no-color','-lock-timeout=5s',path.join(dir,reviewed.id+'.plan')]);
   else{
    await run(['init','-input=false','-no-color']);await run(['validate','-no-color']);
    job.fingerprint=await this.fingerprint(cwd);
    const file=path.join(dir,job.id+'.plan');
    const result=await run(['plan','-input=false','-no-color','-lock-timeout=5s','-detailed-exitcode',...(job.action==='destroy-plan'?['-destroy']:[]),'-out='+file],[0,2]);
    job.hasChanges=result.code===2;
    await chmod(file,0o600);job.planHash=createHash('sha256').update(await readFile(file)).digest('hex');
    const shown=await run(['show','-json',file]);const plan=JSON.parse(shown.stdout);if(plan.errored||plan.complete===false)throw Error('OpenTofu returned an incomplete plan. Resolve deferred resources before applying');
    job.changes=(plan.resource_changes??[]).filter(row=>row.mode==='managed'&&!row.change.actions.every(action=>action==='no-op')).map(row=>({address:row.address,actions:row.change.actions}));
    job.outputs=Object.entries(plan.output_changes??{}).filter(([,value])=>!value.actions.every(action=>action==='no-op')).map(([name,value])=>({name,actions:value.actions}));
    if(await this.fingerprint(cwd)!==job.fingerprint)throw Error('Configuration changed during planning. Create a fresh plan');
   }
   job.status='succeeded';
  }catch(error){job.status='failed';job.error=String(error.message).split(this.ownerKey).join('[redacted]');}
  finally{clearInterval(timer);await journal;job.finishedAt=new Date().toISOString();try{await save(path.join(dir,job.id+'.json'),job);await save(path.join(dir,'latest.json'),job);}finally{this.active.delete(workspace);}}
 }
 execute(args,{cwd,append,accept}){
  return new Promise((resolve,reject)=>{
   const environment={...terminalEnvironment(this.toolRoot),VIRTUFOLD_ENDPOINT:this.origin,VIRTUFOLD_TOKEN:this.ownerKey,TF_CLI_CONFIG_FILE:path.join(cwd,'.virtufold-tofurc'),TF_IN_AUTOMATION:'1'};
   for(const name of Object.keys(environment))if(name==='TF_CLI_ARGS'||name.startsWith('TF_CLI_ARGS_')||name==='TF_WORKSPACE'||name==='TF_DATA_DIR')delete environment[name];
   // An executable plus fixed argument arrays, never a user-provided command or shell.
   const child=spawn(path.join(this.toolRoot,'opentofu',process.platform==='win32'?'tofu.exe':'tofu'),args,{cwd,env:environment,windowsHide:true,stdio:['ignore','pipe','pipe']});
   child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
   let stdout='',tooLarge=false;const json=args[0]==='show';
   child.stdout.on('data',chunk=>{if(json){stdout+=chunk;if(Buffer.byteLength(stdout)>16*1024*1024){tooLarge=true;child.kill();}}else append(chunk.toString());});child.stderr.on('data',chunk=>append(chunk.toString()));
   child.once('error',reject);child.once('exit',code=>tooLarge?reject(Error('Plan JSON exceeds 16 MiB')):accept.includes(code)?resolve({code,stdout}):reject(Error('OpenTofu exited with code '+code+'. Review the log and retained state before retrying.')));
  });
 }
 async handle(req){
  if(!['/api/iac/workspaces','/api/iac/status','/api/iac/run'].includes(req.url))return null;
  if(req.headers.origin!==this.origin||req.headers['x-virtufold-key']!==this.ownerKey||req.headers['x-virtufold-token']!==this.ownerKey)throw operationError('denied','Only the local owner may manage OpenTofu workspaces');
  await assertOrdinaryUser();
  if(req.url==='/api/iac/workspaces'&&req.method==='POST')return {workspaces:await this.list()};
  if(req.method!=='POST')throw Error('Unsupported OpenTofu method');
  let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>4096)throw Error('OpenTofu request too large');}
  const body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['workspace','action','planId'].includes(key)))throw Error('Invalid OpenTofu request');
  return req.url==='/api/iac/status'?this.status(body.workspace):this.start(body.workspace,body.action,body.planId);
 }
}
