import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {monitor} from '../scripts/qmp.mjs';

async function guest(uuid='guest',timeout=100,shutdownTimeout=100){
 const child=Object.assign(new EventEmitter(),{
  stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),
  exitCode:null,signalCode:null
 });
 const qmp=monitor(child,timeout,shutdownTimeout);
 const send=message=>child.stdout.write(JSON.stringify(message)+'\n');
 const commands=[];
 child.stdin.on('data',data=>{
  const {execute,id}=JSON.parse(data);
  commands.push(execute);
  send({event:'RESET'});
  send({id:id+10,error:{desc:'wrong reply'}});
  if(execute==='system_reset')send({id,error:{desc:'reset refused'}});
  else send({id,return:execute==='query-status'?{running:true}:{UUID:'guest'}});
 });
 const ready=qmp.ready(uuid);
 send({QMP:{}});
 await ready;
 assert.deepEqual(commands,['qmp_capabilities','query-uuid','query-status']);
 return {child,qmp,commands,send};
}
test('QMP correlates replies and rejects monitor errors and lost input',async()=>{
 const {qmp,child}=await guest();
 await assert.rejects(qmp.control('reboot'),/reset refused/);
 child.stdin.emit('error',Error('broken pipe'));
 assert.match(qmp.error,/broken pipe/);
 await assert.rejects(qmp.control('shutdown'),/broken pipe/);
});
test('accepted powerdown alone cannot confirm guest exit',async()=>{
 const {qmp,child,commands}=await guest();
 await assert.rejects(qmp.control('shutdown'),/has not exited/);
 assert.equal(commands.at(-1),'system_powerdown');
 assert.equal(child.listenerCount('exit'),0);
 const stopped=qmp.control('shutdown');
 setImmediate(()=>{child.exitCode=0;child.emit('exit',0)});
 await stopped;
});
test('QMP requires the launched guest UUID',()=>assert.rejects(guest('different'),/identity mismatch/));
test('status observes a paused guest after startup',async()=>{
 const {child,qmp,send}=await guest();
 child.stdin.removeAllListeners('data');
 child.stdin.on('data',data=>send({id:JSON.parse(data).id,return:{running:false,status:'paused'}}));
 assert.equal(await qmp.status(),'paused');
});

test('graceful shutdown can outlast the monitor-command deadline without forcing exit',async()=>{
 const {child,qmp}=await guest('guest',25,200);const stopped=qmp.control('shutdown');setTimeout(()=>{child.exitCode=0;child.emit('exit',0)},80);await stopped;assert.equal(child.exitCode,0);
});
