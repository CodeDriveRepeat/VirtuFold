import test from 'node:test';
import assert from 'node:assert/strict';
import {contracts,requireOperation,failure,failureStatus} from '../scripts/capabilities.mjs';
import {validate} from '../scripts/persistent-vms.mjs';

test('both backend contracts expose implemented operations and reject unsupported ones',()=>{
 for(const capabilities of Object.values(contracts)){
  for(const action of ['list','create','start','shutdown','remove'])
   assert.doesNotThrow(()=>requireOperation(capabilities,'vm',action));
  assert.throws(()=>requireOperation(capabilities,'vm','snapshot'),error=>error.outcome==='unsupported');
 }
 assert.throws(()=>requireOperation(contracts.direct,'host','disk'),error=>error.outcome==='unsupported');
 assert.throws(()=>requireOperation(contracts.direct,'vm','console'),error=>error.outcome==='unsupported');
 assert.throws(()=>validate({guestProfile:'windows11'}),error=>error.outcome==='unsupported');
});
test('backend errors retain typed outcomes and legacy error text',()=>{
 const cases=[
  [{outcome:'conflict',message:'Busy'},'conflict',409],
  [{stderr:JSON.stringify({outcome:'conflict',error:'Disk is in use'})},'conflict',409],
  [{code:'ETIMEDOUT',message:'Timed out'},'timeout',504],
  [{code:'EACCES',message:'Denied'},'denied',403],
  [{message:'Failed'},'failed',500],
 ];
 for(const [error,outcome,status] of cases){
  const result=failure(error);
  assert.equal(result.outcome,outcome);assert.equal(failureStatus[outcome],status);
  assert.ok(result.error);
 }
});
