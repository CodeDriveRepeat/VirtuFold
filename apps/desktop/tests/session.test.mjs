import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,access,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

test('a new manager reconnects to the surviving guest and observes its current status',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'virtufold-session-'));
 let pid;
 t.after(async()=>{
  if(pid)try{process.kill(pid)}catch(error){if(error.code!=='ESRCH')throw error}
  await rm(dir,{recursive:true,force:true});
 });
 const fixture=path.join(dir,'guest.mjs');
 await writeFile(fixture,`
 import {writeFileSync,readFileSync} from 'node:fs';
 import {createInterface} from 'node:readline';
 writeFileSync('pid',String(process.pid));
 const uuid=process.argv[process.argv.indexOf('-uuid')+1];
 createInterface({input:process.stdin}).on('line',line=>{
  const {execute,id}=JSON.parse(line);
  const status=readFileSync('status','utf8');
  const result=execute==='query-uuid'?{UUID:uuid}:execute==='query-status'?{running:status==='running',status}:{};
  setTimeout(()=>process.stdout.write(JSON.stringify({id,return:result})+'\\n'),5);
  if(execute==='system_powerdown')setTimeout(()=>process.exit(0),20);
 });
 process.stdout.write(JSON.stringify({QMP:{}})+'\\n');
 `);
 await writeFile(path.join(dir,'status'),'running');
 const id=randomUUID(),session=new URL('../scripts/session.mjs',import.meta.url).href;
 const run=code=>promisify(execFile)(process.execPath,['--input-type=module','-e',
  `import {launchSupervisor,contact} from ${JSON.stringify(session)}; const dir=${JSON.stringify(dir)},id=${JSON.stringify(id)}; ${code}`
 ],{timeout:10000});
 await run(`await launchSupervisor(dir,id,process.execPath,[${JSON.stringify(fixture)}]);`);
 pid=Number(await readFile(path.join(dir,'pid'),'utf8'));
 assert.equal(JSON.parse((await run("console.log(JSON.stringify(await contact(dir,id)))")).stdout).state,'running');
 const simultaneous=JSON.parse((await run("console.log(JSON.stringify(await Promise.all(Array.from({length:4},()=>contact(dir,id)))))")).stdout);
 assert.deepEqual(simultaneous.map(result=>result.state),Array(4).fill('running'));
 const unsupported=await run("try{await contact(dir,id,'eject')}catch(error){console.log(error.outcome)}");
 assert.equal(unsupported.stdout.trim(),'unsupported');
 await writeFile(path.join(dir,'status'),'paused');
 assert.equal(JSON.parse((await run("console.log(JSON.stringify(await contact(dir,id)))")).stdout).state,'paused');
 await run("await contact(dir,id,'shutdown');");
 pid=undefined;
 await assert.rejects(access(path.join(dir,'running.lock')),{code:'ENOENT'});
});
