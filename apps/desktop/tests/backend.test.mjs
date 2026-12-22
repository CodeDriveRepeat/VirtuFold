import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectedBackend} from '../scripts/backend.mjs';
test('Linux preserves libvirt defaults and explicitly opts into direct profiles',()=>{
 assert.equal(selectedBackend('linux',[],{}),'libvirt');assert.equal(selectedBackend('linux',['--backend=direct'],{}),'direct');
 assert.equal(selectedBackend('linux',[],{VIRTUFOLD_BACKEND:'direct'}),'direct');assert.equal(selectedBackend('darwin',[],{}),'direct');
 assert.throws(()=>selectedBackend('darwin',['--backend=libvirt'],{}),/requires Linux/);assert.throws(()=>selectedBackend('linux',['--backend=unknown'],{}),/must be/);
 assert.throws(()=>selectedBackend('linux',['--backend=direct','--backend=libvirt'],{}),/one VM backend/);
});
