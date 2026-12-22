// Private, bounded receiver used only by disposable Windows acceptance guests.
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFile,writeFile,appendFile} from 'node:fs/promises';
import {once} from 'node:events';
import path from 'node:path';
export async function reportReceiver(evidence,id){
 const file=path.join(evidence,'report-callback.private.json');let config;
 try{config=JSON.parse(await readFile(file,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
 if(config&&(!Number.isInteger(config.port)||config.port<1024||config.port>65535||!/^[a-f0-9]{64}$/.test(config.token)))throw Error('Invalid private acceptance callback; preserve it for recovery');
 const token=config?.token??randomBytes(32).toString('hex');let latest;
 const phases=new Set(['bootstrap-started','bootstrap-error','reporter-registered','login-pending','reporter-started','tpm-query','desktop-wait']);
 const server=createServer((request,response)=>{
  if(request.method!=='POST'||request.url!=='/'+token){response.writeHead(403).end();return;}
  let size=0;const chunks=[];
  request.on('data',chunk=>{size+=chunk.length;if(size>16384){response.writeHead(413).end();request.destroy();}else chunks.push(chunk);});
  request.on('error',()=>{});
  request.on('end',()=>{void (async()=>{
   if(size>16384)return;
   const body=Buffer.concat(chunks).toString('utf8');
   if(phases.has(body)){
    await appendFile(path.join(evidence,'report-progress.ndjson'),JSON.stringify({id,at:new Date().toISOString(),phase:body})+'\n',{mode:0o600});
    console.log(JSON.stringify({id,guestReportPhase:body}));response.writeHead(204).end();return;
   }
   let report;try{report=JSON.parse(body);}catch{response.writeHead(400).end();return;}
   if(report.id!==id||typeof report.osCaption!=='string'){response.writeHead(400).end();return;}
   await writeFile(path.join(evidence,'guest-http-report.json'),JSON.stringify(report,null,2),{mode:0o600});latest=report;response.writeHead(204).end();
  })().catch(()=>{if(!response.headersSent)response.writeHead(500);response.end();});});
 });
 server.requestTimeout=5000;server.headersTimeout=5000;server.keepAliveTimeout=500;
 server.listen(config?.port??0,'127.0.0.1');await once(server,'listening');
 const port=server.address().port;
 try{if(!config)await writeFile(file,JSON.stringify({version:1,port,token}),{flag:'wx',mode:0o600});}
 catch(error){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));throw error;}
 return {guestUri:`http://10.0.2.2:${port}/${token}`,hostUri:`http://127.0.0.1:${port}/${token}`,reset(){latest=undefined;},latest(){return latest;},async close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
}
