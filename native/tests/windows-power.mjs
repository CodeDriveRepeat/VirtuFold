// Explicit native check: temporary power requests only, no power-plan changes.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {holdWindowsPower} from '../../apps/desktop/scripts/windows-power.mjs';
assert.equal(process.platform,'win32');
const run=promisify(execFile),powercfg=path.join(process.env.SystemRoot,'System32/powercfg.exe');
const scheme=async()=>(await run(powercfg,['/getactivescheme'],{windowsHide:true})).stdout.trim();
const before=await scheme();let first,second;
try{
 first=await holdWindowsPower();second=await holdWindowsPower();assert.equal(first.active,true);assert.equal(second.active,true);
 await first.close();assert.equal(first.active,false);assert.equal(second.active,true);
 await second.close();assert.equal(second.active,false);assert.equal(await scheme(),before);
 console.log(JSON.stringify({nativeWindowsPowerRequests:true,independentLifetimes:true,released:true,powerPlanUnchanged:true}));
}finally{await first?.close();await second?.close();}
