import test from 'node:test';
import assert from 'node:assert/strict';
import {reportStartupError} from '../scripts/startup-error.mjs';

const message='Port occupied: "quotes"; $(touch /unexpected) & <markup>\nChoose another VIRTUFOLD_PORT.';
test('Windows startup errors are bounded dialogs with message data outside PowerShell source',async()=>{
 let command;const logs=[];
 await reportStartupError(Error(message),{platform:'win32',env:{SystemRoot:'C:\\Windows'},args:[],log:value=>logs.push(value),run:async(...args)=>{command=args;}});
 assert.equal(command[0],'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
 const source=Buffer.from(command[1].at(-1),'base64').toString('utf16le');
 assert.match(source,/Popup\(\$env:VIRTUFOLD_STARTUP_ERROR,15/);assert.ok(!source.includes(message));
 assert.equal(command[2].env.VIRTUFOLD_STARTUP_ERROR,message);assert.equal(command[2].timeout,20000);assert.notEqual(command[2].shell,true);
 assert.match(logs[0],/Port occupied/);
});
test('macOS and Linux startup dialogs pass error messages as arguments without markup or shell expansion',async()=>{
 for(const platform of ['darwin','linux']){
  let command;
  await reportStartupError(Error(message),{platform,env:{DISPLAY:':0'},args:[],log:()=>{},run:async(...args)=>{command=args;}});
  assert.equal(command[2].timeout,20000);assert.notEqual(command[2].shell,true);
  if(platform==='darwin'){assert.equal(command[0],'/usr/bin/osascript');assert.equal(command[1].at(-1),message);assert.ok(!command[1][1].includes(message));}
  else{assert.equal(command[0],'/usr/bin/zenity');assert.ok(command[1].includes('--no-markup'));assert.ok(command[1].includes('--text='+message));}
 }
});
test('CI, headless and explicit CLI modes retain stderr without native dialogs; missing dialog tools are harmless',async()=>{
 for(const configuration of [{platform:'win32',env:{CI:'true'},args:[]},{platform:'win32',env:{},args:['--quit']},{platform:'darwin',env:{},args:['--no-open']},{platform:'linux',env:{},args:[]}]){
  const logs=[];await reportStartupError(Error(message),{...configuration,log:value=>logs.push(value),run:async()=>assert.fail('Unexpected native dialog')});assert.equal(logs.length,1);
 }
 const logs=[];await reportStartupError(Error(message),{platform:'linux',env:{DISPLAY:':0'},args:[],log:value=>logs.push(value),run:async()=>{throw Error('zenity missing');}});assert.equal(logs.length,2);
});
