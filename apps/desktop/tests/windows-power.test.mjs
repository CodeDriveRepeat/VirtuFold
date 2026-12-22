import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {holdWindowsPower} from '../scripts/windows-power.mjs';
function helper({ready=true,fail=false}={}){
 const child=new EventEmitter();Object.assign(child,{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),exitCode:null,signalCode:null});
 function close(code,signal){if(child.exitCode!==null||child.signalCode!==null)return;child.exitCode=code;child.signalCode=signal;child.stdout.end();child.stderr.end();child.emit('close',code,signal);}
 child.kill=()=>close(null,'SIGTERM');child.stdin.on('finish',()=>close(0,null));
 setImmediate(()=>{if(fail)close(1,null);else if(ready)child.stdout.write('VF_POWER_READY\n');});
 return child;
}
test('VM power request follows helper lifetime and releases idempotently',async()=>{
 let child;const request=await holdWindowsPower({platform:'win32',spawnProcess:(_file,_args,options)=>{assert.equal(options.windowsHide,true);return child=helper();}});
 assert.equal(request.active,true);await request.close();assert.equal(request.active,false);assert.equal(child.exitCode,0);await request.close();
});
test('power request startup rejection and timeout do not leave a helper running',async()=>{
 await assert.rejects(holdWindowsPower({platform:'win32',spawnProcess:()=>helper({fail:true})}),/helper failed/);
 const child=helper({ready:false});await assert.rejects(holdWindowsPower({platform:'win32',spawnProcess:()=>child,timeoutMs:10}),/timed out/);assert.equal(child.signalCode,'SIGTERM');
 const noop=await holdWindowsPower({platform:'linux',spawnProcess:()=>{throw Error('Must not spawn');}});assert.equal(noop.active,false);await noop.close();
});
