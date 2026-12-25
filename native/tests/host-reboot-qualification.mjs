// Run prepare before restarting a dedicated host, then verify on that same host.
// This checks host restart/lock recovery only; guest boot is a separate gate.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {open,mkdir,lstat,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {pathToFileURL} from 'node:url';
import {userInfo} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

export function requireActualHostRestart(before,after){
 assert.ok(before.machine && before.boot && after.machine && after.boot,'Reliable host and kernel boot identities are required');
 assert.equal(after.machine,before.machine,'Continuation must run on the original host');
 assert.equal(after.platform,before.platform,'Host platform changed');
 assert.equal(after.uid,before.uid,'Continuation must run as the original account');
 assert.notEqual(after.boot,before.boot,'No host restart witnessed; restarting an application or guest does not qualify');
}
async function digest(file){
 const info=await lstat(file);assert.ok(info.isFile()&&!info.isSymbolicLink(),'Evidence inputs must be regular files');
 const handle=await open(file,'r');
 try{const hash=createHash('sha256');for await(const chunk of handle.createReadStream({autoClose:false}))hash.update(chunk);return hash.digest('hex');}
 finally{await handle.close();}
}
export async function hostRestartQualification({phase,evidence,app,files=[],sourceRevision}){
 assert.ok(['prepare','verify'].includes(phase),'Expected prepare or verify');
 assert.ok(path.isAbsolute(evidence)&&path.isAbsolute(app),'Use absolute evidence and installed application paths');
 assert.ok(!process.getuid||process.getuid()!==0,'Run as the ordinary installed account');
 if(process.platform==='win32'){
  const shell=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
  const {stdout}=await promisify(execFile)(shell,['-NoProfile','-NonInteractive','-Command','([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)'],{windowsHide:true,timeout:10000});
  assert.equal(stdout.trim(),'False','Run as the ordinary installed account, not an elevated administrator');
 }
 const ownership=await import(pathToFileURL(path.join(app,'scripts/owned-lock.mjs')).href);
 const current={platform:process.platform,uid:process.getuid?.()??userInfo().username,machine:await ownership.machineIdentity(),boot:await ownership.hostBootIdentity()};
 const manifest=path.join(app,'application-update.json');
 const stateFile=path.join(evidence,'host-restart-before.json');
 if(phase==='prepare'){
  assert.match(sourceRevision??'',/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/,'Exact source revision required');
  assert.ok(current.machine&&current.boot,'Reliable host identity unavailable');
  await mkdir(evidence,{mode:0o700}); // Never reuse a prior qualification directory.
  const inputs=[];
  for(const file of files){assert.ok(path.isAbsolute(file),'Use absolute data paths');inputs.push({path:file,sha256:await digest(file)});}
  assert.ok(inputs.length,'Record at least one disposable guest data file');
  const before={schemaVersion:1,sourceRevision,at:new Date().toISOString(),app,identity:current,manifestSha256:await digest(manifest),files:inputs};
  for(const kind of ['worker','mutation'])await ownership.acquireOwnedLock(path.join(evidence,kind+'.lock'),kind);
  const state=await open(stateFile,'wx',0o600);
  try{await state.writeFile(JSON.stringify(before,null,2)+'\n');await state.sync();}finally{await state.close();}
  if(process.platform!=='win32'){const dir=await open(evidence,'r');try{await dir.sync();}finally{await dir.close();}}
  return {prepared:true,evidence,hostRestartQualified:false,message:'Restart this dedicated host, then run verify as this account. Guest boot remains separate.'};
 }
 const info=await lstat(evidence);assert.ok(info.isDirectory()&&!info.isSymbolicLink(),'Evidence directory must not be a link');
 if(process.getuid)assert.equal(info.uid,process.getuid(),'Evidence belongs to another account');
 const before=JSON.parse(await readFile(stateFile,'utf8'));
 assert.equal(before.schemaVersion,1);assert.equal(before.app,app,'Installed application path changed');
 requireActualHostRestart(before.identity,current);
 assert.equal(await digest(manifest),before.manifestSha256,'Installed payload changed during restart qualification');
 assert.ok(Array.isArray(before.files)&&before.files.length,'Missing guest data evidence');
 for(const file of before.files)assert.equal(await digest(file.path),file.sha256,'Guest data changed across restart: '+file.path);
 for(const kind of ['worker','mutation']){
  const lock=path.join(evidence,kind+'.lock');
  await ownership.recoverOwnedLock(lock);
  await assert.rejects(lstat(lock),{code:'ENOENT'},'Previous-boot ownership was not recovered');
 }
 const result={schemaVersion:1,kind:'host-restart-lock-recovery',sourceRevision:before.sourceRevision,platform:process.platform,preparedAt:before.at,verifiedAt:new Date().toISOString(),beforeIdentity:before.identity,afterIdentity:current,manifestSha256:before.manifestSha256,files:before.files,hostRestartQualified:true,lockRecoveryQualified:true,guestBootQualified:false,scope:'Actual host restart, previous-boot lock recovery and selected file preservation only; installed relaunch and guest boot must be qualified separately.'};
 await writeFile(path.join(evidence,'host-restart-result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});
 return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [phase,...args]=process.argv.slice(2),options={phase,files:[]};
  while(args.length){const flag=args.shift(),value=args.shift();assert.ok(value,'Missing option value');if(flag==='--data')options.files.push(value);else if(flag==='--evidence')options.evidence=value;else if(flag==='--app')options.app=value;else if(flag==='--source-revision')options.sourceRevision=value;else throw Error('Unknown option: '+flag);}
  console.log(JSON.stringify(await hostRestartQualification(options),null,2));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
