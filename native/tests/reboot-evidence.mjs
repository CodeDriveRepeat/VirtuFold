import {readdir,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
// Qualification must witness a guest-requested reset during the uninterrupted
// installation, not infer success from a later manual cold continuation.
async function completedBoots(directory,id){
 const boots=[];
 for(const name of await readdir(directory)){
  if(!/^boot-[a-f0-9-]{36}\.ndjson$/.test(name))continue;
  const bytes=await readFile(path.join(directory,name));
  const rows=bytes.toString('utf8').trim().split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
  if(!rows.length||rows.some(row=>row.id!==id))continue;
  if(rows[0].phase!=='launch')continue;
  if(rows[0].powerRequestActive!==true)continue;
  let uninterrupted=true;
  for(let index=1;index<rows.length;index++){
   const elapsed=Date.parse(rows[index].at)-Date.parse(rows[index-1].at);
   if(!Number.isFinite(elapsed)||elapsed<0||elapsed>300000)uninterrupted=false;
  }
  if(!uninterrupted)continue;
  const resets=rows.filter(row=>row.event==='RESET'&&row.guest===true&&row.reason==='guest-reset').length;
  const exit=rows.at(-1);
  if(exit.phase==='exit'&&exit.code===0&&exit.signal===null)boots.push({journal:name,sha256:createHash('sha256').update(bytes).digest('hex'),resets,launch:rows[0],exit,guestShutdown:rows.some(row=>row.event==='SHUTDOWN'&&row.guest===true&&row.reason==='guest-shutdown')});
 }
 return boots;
}
export async function guestRebootEvidence(directory,id){
 const evidence=(await completedBoots(directory,id)).filter(boot=>boot.launch.installation===true&&boot.resets>0).map(({journal,sha256,resets})=>({journal,sha256,resets}));
 if(!evidence.length)throw Error('No completed installation journal witnesses a guest-requested reboot; manual continuation does not qualify the reboot workflow.');
 return evidence;
}
export async function hardwareColdBootEvidence(directory,id){
 const boots=await completedBoots(directory,id);
 for(const first of boots.filter(boot=>boot.launch.installation===true&&boot.launch.continued===false&&boot.resets>0&&boot.guestShutdown)){
  if(!['sata','nvme'].includes(first.launch.controller)||!['whpx','tcg'].includes(first.launch.accelerator)||first.launch.variableTransport!=='pio')continue;
  for(const cold of boots.filter(boot=>boot.launch.installation===false&&boot.launch.continued===false&&boot.guestShutdown)){
   if(!Number.isInteger(first.launch.pid)||first.launch.pid<1||!Number.isInteger(cold.launch.pid)||cold.launch.pid<1||first.launch.pid===cold.launch.pid)continue;
   if(Date.parse(cold.launch.at)<Date.parse(first.exit.at))continue;
   if(['controller','accelerator','variableTransport'].some(key=>first.launch[key]!==cold.launch[key]))continue;
   return {firstJournal:first.journal,firstSha256:first.sha256,firstPid:first.launch.pid,poweredOffAt:first.exit.at,coldJournal:cold.journal,coldSha256:cold.sha256,coldPid:cold.launch.pid,coldStartedAt:cold.launch.at,coldPoweredOffAt:cold.exit.at,installationIsoAttached:false};
  }
 }
 throw Error('Cold boot requires distinct, normally shut down VM processes in order, with no installation ISO or manual continuation.');
}
