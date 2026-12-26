import test from 'node:test';
import assert from 'node:assert/strict';
import {guestTextKeys,typeGuestText} from '../scripts/guest-input.mjs';
test('text entry sends keyboard input and normalizes line endings',async()=>{
 const sent=[];await typeGuestText({sendKey:(...args)=>sent.push(args)},'a\r\nb\tΩ',{delay:async()=>{}});
 assert.deepEqual(sent,[[97,'Unidentified'],[0xff0d,'Enter'],[98,'Unidentified'],[0xff09,'Tab'],[0x010003a9,'Unidentified']]);
});
test('invalid input is rejected before sending any key',async()=>{
 for(const text of ['', 'x'.repeat(4097),'valid\x00unsafe','\ud800']){let sent=0;await assert.rejects(typeGuestText({sendKey:()=>sent++},text,{delay:async()=>{}}));assert.equal(sent,0);}
});
test('cancel and connection loss stop further key input',async()=>{
 const controller=new AbortController(),sent=[];await assert.rejects(typeGuestText({sendKey:key=>sent.push(key)},'abc',{signal:controller.signal,delay:async()=>controller.abort()}));assert.deepEqual(sent,[97]);
 let connected=true;sent.length=0;await assert.rejects(typeGuestText({sendKey:key=>sent.push(key)},'abc',{connected:()=>connected,delay:async()=>{connected=false;}}),/disconnected/);assert.deepEqual(sent,[97]);
});
