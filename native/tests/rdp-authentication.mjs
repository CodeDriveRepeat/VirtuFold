// Opt-in NLA check for an already observed, exactly owned disposable guest.
// The production viewer remains the system RDP client.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
export async function verifyRdpAuthentication({evidence,id,port,report,qmp}){
 assert.equal(path.dirname(evidence),path.join(root,'apps/desktop/test-evidence'));
 assert.match(path.basename(evidence),/^windows11-[a-f0-9-]{36}$/);
 const identity=JSON.parse(await readFile(path.join(evidence,'identity.json'),'utf8'));
 assert.equal(identity.id,id);assert.equal(identity.rdpPort,port);assert.equal(report.id,id);
 assert.equal(await qmp.status(),'running');assert.equal(report.rdpEnabled,true);assert.equal(report.rdpNlaRequired,true);
 assert.match(report.rdpCertificateSha256??'',/^[A-Fa-f0-9]{64}$/,'The guest must report its own RDP certificate before credentials are sent');
 const credentials=JSON.parse(await readFile(path.join(evidence,'credentials.private.json'),'utf8'));
 assert.equal(credentials.user,'VirtuFoldTest');assert.match(credentials.password,/^[A-Za-z0-9_!\-]+$/);
 const client=path.join(root,'.native-build/rdp-client/ucrt64/bin/sdl-freerdp.exe');
 const env={...process.env,PATH:[path.dirname(client),path.join(root,'.native-build/msys64/ucrt64/bin'),process.env.PATH].join(path.delimiter)};
 const args=[`/v:127.0.0.1:${port}`,`/u:${credentials.user}`,'/d:.','/from-stdin',`/cert:fingerprint:sha256:${report.rdpCertificateSha256}`,'+auth-only','-clipboard','/log-level:ERROR'];
 // Never pass a password on the command line or retain client diagnostic output.
 const child=spawn(client,args,{env,windowsHide:true,stdio:['pipe','ignore','ignore']});
 const result=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{child.kill();reject(Error('Pinned RDP NLA authentication timed out'));},90000);
  child.once('error',()=>{clearTimeout(timer);reject(Error('Isolated RDP acceptance client could not start'));});
  child.once('close',(code,signal)=>{clearTimeout(timer);resolve({code,signal});});
  child.stdin.on('error',()=>{});child.stdin.end(credentials.password+'\n');
 });
 assert.equal(result.code,0,'Pinned RDP NLA authentication failed; client diagnostics are suppressed to protect credentials');
 return {nlaAuthentication:true,certificatePinned:true,client:'FreeRDP acceptance client; production uses system mstsc',scope:'Authentication only; visual interaction requires a separate desktop check'};
}
