// Real QEMU CRB register/command path, using disposable software TPM state.
// No guest OS or physical host TPM is involved.
import assert from 'node:assert/strict';
import net from 'node:net';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,writeFile,readFile,copyFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {nativeTpmStatus,provisionTpm,checkTpmState,tpmArgs} from '../../apps/desktop/scripts/tpm.mjs';
import {storagePrimaryCommand,storagePrimaryPublic} from './tpm-commands.mjs';

const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
const binary=path.resolve(process.argv[2]||path.join(root,'.native-build/qemu-11.2-build/qemu-system-x86_64.exe'));
const accelerator=process.argv[3]||'qtest';
assert.ok(['qtest','whpx','tcg'].includes(accelerator),'Choose a test accelerator explicitly');
const bootFirmware=process.env.VIRTUFOLD_TPM_FIRMWARE==='1';
assert.ok(!bootFirmware||accelerator!=='qtest','Firmware execution requires an explicit CPU accelerator');
const runtime=path.join(root,'.native-build/tpm-build/Release');
const tool=path.join(runtime,'virtufold-tpm-tool.exe');
const env={...process.env,PATH:path.join(root,'.native-build/msys64/ucrt64/bin')+path.delimiter+process.env.PATH};
process.env.PATH=env.PATH;
const evidence=path.join(root,'apps/desktop/test-evidence','qemu-tpm-'+randomUUID());
await mkdir(evidence,{recursive:true});
const vmId=randomUUID();
const status=await nativeTpmStatus(runtime,binary);
assert.equal(status.available,true,status.reason);
await provisionTpm(evidence,vmId,status);
await checkTpmState(evidence,vmId);
if(bootFirmware){
 for(const [source,target] of [['edk2-x86_64-code.fd','uefi-code.fd'],['edk2-i386-vars.fd','uefi-vars.fd']])
  await copyFile(path.join(process.env.ProgramFiles||'C:/Program Files','qemu/share',source),path.join(evidence,target));
}
const base=0xfed40000;
const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16BE(n);return b;};
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
const auth=Buffer.concat([u32(0x40000009),u16(0),Buffer.from([0]),u16(0)]);
const owner=u32(0x40000001),index=u32(0x01500020);
const payload=Buffer.from('QEMU CRB persistent state '+randomUUID());
function command(code,body,session=false){return Buffer.concat([u16(session?0x8002:0x8001),u32(body.length+10),u32(code),body]).toString('hex');}
const readNv=command(0x14e,Buffer.concat([owner,index,u32(auth.length),auth,u16(payload.length),u16(0)]),true);

async function openQemu(){
 const deviceArgs=await tpmArgs(evidence,vmId,{tpm:'tpm-crb'},runtime,binary);
 const server=net.createServer();server.listen(0,'127.0.0.1');await once(server,'listening');
 const accepted=once(server,'connection');
 const child=spawn(binary,['-machine','q35','-accel',accelerator,...(accelerator==='qtest'?[]:['-S']),'-m','128','-display','none','-audio','none','-nic','none',
  '-L',path.join(process.env.ProgramFiles||'C:/Program Files','qemu/share'),
  ...(bootFirmware?['-drive','if=pflash,format=raw,unit=0,readonly=on,file=uefi-code.fd','-drive','if=pflash,format=raw,unit=1,file=uefi-vars.fd']:[]),
  '-qtest',`tcp:127.0.0.1:${server.address().port}`,'-qtest-log','NUL','-qmp','stdio',
  ...deviceArgs],
  {cwd:evidence,env,windowsHide:true,stdio:['pipe','pipe','pipe']});
 let stderr='';child.stderr.on('data',b=>{stderr+=b;});
 child.stdin.on('error',()=>{});
 child.on('exit',(code,signal)=>{writeFile(path.join(evidence,'qemu-stderr.log'),JSON.stringify({code,signal})+'\n'+stderr).catch(()=>{});});
 const exited=once(child,'exit');
 let qmpBuffer='',sequence=10;const qmpReplies=new Map();
 const ready=new Promise((resolve,reject)=>{
  child.stdout.on('data',chunk=>{
   qmpBuffer+=chunk;let end;
   while((end=qmpBuffer.indexOf('\n'))>=0){
    const line=qmpBuffer.slice(0,end).trim();qmpBuffer=qmpBuffer.slice(end+1);if(!line)continue;
    let message;try{message=JSON.parse(line);}catch(error){reject(error);continue;}
    if(message.QMP)child.stdin.write(JSON.stringify({execute:'qmp_capabilities',id:1})+'\n');
    else if(message.id===1)child.stdin.write(JSON.stringify({execute:'query-status',id:2})+'\n');
    else if(message.id===2){if(message.error)reject(Error(JSON.stringify(message.error)));else resolve();}
    else if(qmpReplies.has(message.id)){const reply=qmpReplies.get(message.id);qmpReplies.delete(message.id);if(message.error)reply.reject(Error(JSON.stringify(message.error)));else reply.resolve(message.return);}
   }
  });
 });
 // Attach rejection handling immediately, even if QEMU fails before connecting.
 const initialized=Promise.race([ready,exited.then(([code])=>{throw Error(`QEMU exited ${code}: ${stderr}`);})]);
 initialized.catch(()=>{});
 function qmp(execute){
  const id=sequence++;
  const reply=new Promise((resolve,reject)=>{qmpReplies.set(id,{resolve,reject});child.stdin.write(JSON.stringify({execute,id})+'\n');});
  return Promise.race([reply,exited.then(([code])=>{throw Error(`QEMU exited ${code}: ${stderr}`);})]);
 }
 const lifetime=setTimeout(()=>child.kill(),60000);
 child.on('exit',()=>clearTimeout(lifetime));
 let socket,connectionTimer;
 try{
  [socket]=await Promise.race([accepted,exited.then(([code])=>{throw Error(`QEMU exited ${code}: ${stderr}`);}),new Promise((_,reject)=>{connectionTimer=setTimeout(()=>reject(Error('QEMU qtest connection timed out: '+stderr)),30000);})]);
 }catch(error){child.kill();server.close();throw error;}finally{clearTimeout(connectionTimer);}
 server.close();socket.setEncoding('utf8');
 let buffered='';const lines=[],waiting=[];
 socket.on('data',chunk=>{buffered+=chunk;let end;while((end=buffered.indexOf('\n'))>=0){const line=buffered.slice(0,end).trim();buffered=buffered.slice(end+1);if(line.startsWith('IRQ '))continue;const waiter=waiting.shift();if(waiter)waiter.resolve(line);else lines.push(line);}});
 socket.on('close',()=>{for(const waiter of waiting.splice(0))waiter.reject(Error('Qtest connection closed: '+stderr));});
 socket.on('error',error=>{for(const waiter of waiting.splice(0))waiter.reject(Error('Qtest socket error: '+error.message+'; '+stderr));});
 async function q(command){
  const answer=lines.length?Promise.resolve(lines.shift()):new Promise((resolve,reject)=>waiting.push({resolve,reject}));
  socket.write(command+'\n');
  let timer;const result=await Promise.race([answer,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Qtest timeout: '+command)),10000);})]).finally(()=>clearTimeout(timer));
  assert.match(result,/^OK(?: |$)/,command+': '+result);return result.slice(2).trim();
 }
 try{
 const read32=async offset=>Number(BigInt(await q(`readl 0x${(base+offset).toString(16)}`)));
 const write32=(offset,value)=>q(`writel 0x${(base+offset).toString(16)} 0x${value.toString(16)}`);
 await initialized;
 if(bootFirmware){await qmp('cont');await delay(20000);await qmp('stop');}
 await write32(8,1); // request locality zero
 assert.ok((await read32(12))&1,'TPM CRB grants locality');
 const commandAddress=BigInt(await q(`readq 0x${(base+0x5c).toString(16)}`));
 const responseAddress=BigInt(await q(`readq 0x${(base+0x68).toString(16)}`));
 assert.ok(commandAddress>=BigInt(base));assert.ok(responseAddress>=BigInt(base));
 async function execute(hex){
  await write32(0x40,1);await q(`write 0x${commandAddress.toString(16)} ${hex.length/2} 0x${hex}`);await write32(0x4c,1);
  const deadline=Date.now()+10000;
  while((await read32(0x4c))&1){if(Date.now()>deadline)throw Error('TPM command did not complete');await delay(10);}
  const header=Buffer.from((await q(`read 0x${responseAddress.toString(16)} 10`)).replace(/^0x/,''),'hex');
  assert.equal(header.length,10);const size=header.readUInt32BE(2);assert.ok(size>=10&&size<=3968);
  const response=Buffer.from((await q(`read 0x${responseAddress.toString(16)} ${size}`)).replace(/^0x/,''),'hex');
  assert.equal(response.readUInt32BE(6),0,response.toString('hex'));return response;
 }
 return {execute,async close(){socket.destroy();child.kill();const [code,signal]=await exited;await writeFile(path.join(evidence,'qemu-stderr.log'),JSON.stringify({code,signal})+'\n'+stderr);}};
 }catch(error){socket.destroy();await Promise.race([exited,delay(250)]);child.kill();const [code,signal]=await exited;await writeFile(path.join(evidence,'qemu-stderr.log'),JSON.stringify({code,signal})+'\n'+stderr);throw Error(`${error.message}; QEMU exit ${code} ${signal}; ${stderr}; evidence ${evidence}`);}
}

let qemu;
try{
 qemu=await openQemu();
 if(!bootFirmware)await qemu.execute('80010000000c000001440000'); // otherwise firmware sends Startup
 await assert.rejects(promisify(execFile)(tool,['--command','80010000000b0000014301'],{cwd:evidence,windowsHide:true,timeout:10000}),
  'A second process must not open the running VM TPM state');
 await qemu.execute('80010000000b0000014301'); // TPM2_SelfTest(full)
 const firstPrimary=storagePrimaryPublic(await qemu.execute(storagePrimaryCommand().toString('hex')));
 const capability=await qemu.execute('8001000000160000017a000000060000010000000001');
 assert.equal(capability.readUInt32BE(19),0x100,'TPM_PT_FAMILY_INDICATOR property');
 assert.equal(capability.readUInt32BE(23),0x322e3000,'TPM family is 2.0');
 if(bootFirmware){
  const pcr=await qemu.execute('8001000000140000017e00000001000b03010000');
  assert.equal(pcr.readUInt32BE(14),1);assert.equal(pcr.readUInt16BE(18),0x000b);assert.equal(pcr.readUInt32BE(24),1);assert.equal(pcr.readUInt16BE(28),32);
  assert.notDeepEqual(pcr.subarray(30,62),Buffer.alloc(32),'Executing UEFI firmware must extend SHA-256 PCR 0');
 }
 const publicArea=Buffer.concat([index,u16(0x000b),u32(0x02020002),u16(0),u16(payload.length)]);
 await qemu.execute(command(0x12a,Buffer.concat([owner,u32(auth.length),auth,u16(0),u16(publicArea.length),publicArea]),true));
 await qemu.execute(command(0x137,Buffer.concat([owner,index,u32(auth.length),auth,u16(payload.length),payload,u16(0)]),true));
 await qemu.close();qemu=null;
 assert.equal((await readFile(path.join(evidence,'NVChip'))).length,16384);
 qemu=await openQemu();if(!bootFirmware)await qemu.execute('80010000000c000001440000');
 await qemu.execute('80010000000b0000014301');
 const restoredPrimary=storagePrimaryPublic(await qemu.execute(storagePrimaryCommand().toString('hex')));
 assert.deepEqual(restoredPrimary,firstPrimary,'The standard storage primary must retain its public identity after QEMU restarts');
 const restored=await qemu.execute(readNv);
 assert.equal(restored.readUInt16BE(14),payload.length);assert.deepEqual(restored.subarray(16,16+payload.length),payload);
 const result={evidence,accelerator,realQemuCrbDevice:true,tpm2StartupAndSelfTest:true,exclusiveStateOwnership:true,nvValueSurvivesQemuProcessRestart:true,storagePrimaryCreated:true,storagePrimaryIdentitySurvivesRestart:true,...(bootFirmware?{uefiExecutedAndMeasuredPcr0:true}:{})};
 await writeFile(path.join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{if(qemu)await qemu.close();}
