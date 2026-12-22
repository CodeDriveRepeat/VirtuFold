// Opt-in: downloads a full FreeBSD ISO into an ignored, isolated library.
import assert from 'node:assert/strict';
import {mkdir,writeFile,stat} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
import {OsLibrary} from '../scripts/os-library.mjs';
const evidence=path.resolve('test-evidence','os-download-'+randomUUID());await mkdir(evidence,{recursive:true});
const library=new OsLibrary({directory:path.join(evidence,'library')});
const {id}=await library.start('freebsd');
console.log(JSON.stringify({evidence,id,stage:'Downloading the official current stable FreeBSD ISO'}));
const deadline=Date.now()+20*60*1000;let job;
try{
 while(Date.now()<deadline){
  job=(await library.snapshot()).downloads.find(row=>row.id===id);
  if(job&&!['downloading','verifying'].includes(job.status)&&!library.active.has(id))break;
  await delay(1000);
 }
 assert.equal(job?.status,'ready',job?.error||'Download timed out');assert.equal((await stat(job.file)).size,job.bytes);
 const restarted=new OsLibrary({directory:library.directory});const recovered=(await restarted.snapshot()).downloads.find(row=>row.id===id);
 assert.equal(recovered.status,'ready');assert.equal(recovered.file,job.file);
 await assert.rejects(restarted.start('freebsd'),/already exists/);
 const result={evidence,officialIsoDownloaded:true,sha256Verified:true,managerRestartRetained:true,overwriteRefused:true,download:job};
 await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{if(library.active.has(id)){library.cancel(id);while(library.active.has(id))await delay(100);}}
