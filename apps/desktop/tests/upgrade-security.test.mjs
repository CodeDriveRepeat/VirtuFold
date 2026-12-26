import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

// A child isolates the regression: an uncaught upgrade listener would terminate
// the child rather than the test runner. Use only its disposable loopback port.
test('malformed HTTP upgrade targets are denied without terminating the manager', {timeout:15000}, async()=>{
 const consoleModule=new URL('../scripts/remote-console.mjs',import.meta.url).href;
 const shellModule=new URL('../scripts/cloud-shell.mjs',import.meta.url).href;
 const fixture=String.raw`
  import assert from 'node:assert/strict';
  import {createServer} from 'node:http';
  import {connect} from 'node:net';
  import {once} from 'node:events';
  import {RemoteConsoles} from ${JSON.stringify(consoleModule)};
  import {CloudShell} from ${JSON.stringify(shellModule)};
  const server=createServer((_req,res)=>res.end('alive'));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const port=server.address().port,origin='http://127.0.0.1:'+port;
  const consoleService=new RemoteConsoles({origin,ownerKey:'fixture',describe:()=>{throw Error('Unauthorized endpoint lookup');}});
  const shell=new CloudShell({origin,ownerKey:'fixture'});
  consoleService.attach(server);shell.attach(server);
  let upgrades=0;server.on('upgrade',()=>upgrades++);
  try{
   for(const target of ['http://[','//[']){
    const socket=connect(port,'127.0.0.1');socket.setEncoding('utf8');
    let response='';socket.on('data',chunk=>response+=chunk);
    socket.setTimeout(2000,()=>socket.destroy(Error('upgrade timeout')));
    await once(socket,'connect');
    socket.end('GET '+target+' HTTP/1.1\r\nHost: 127.0.0.1:'+port+'\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
    await once(socket,'close');assert.match(response,/^HTTP\/1.1 403 Forbidden/);
    assert.equal(await (await fetch(origin)).text(),'alive');
   }
   assert.equal(upgrades,2,'Both malformed targets must reach the actual Node upgrade dispatcher');
   console.log('malformed-upgrade-denied; manager-alive');
  }finally{consoleService.close();shell.close();await new Promise(resolve=>server.close(resolve));}
 `;
 const {stdout}=await promisify(execFile)(process.execPath,['--input-type=module','-e',fixture],{timeout:10000});
 assert.match(stdout,/malformed-upgrade-denied; manager-alive/);
});
