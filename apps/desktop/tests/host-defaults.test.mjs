import test from 'node:test';
import assert from 'node:assert/strict';
import {hostDefaults} from '../scripts/host-defaults.mjs';
test('ISO examples use the host home Downloads directory with native separators',()=>{
 assert.equal(hostDefaults('win32','C:\\Users\\TomBlanchard').isoExample,'C:\\Users\\TomBlanchard\\Downloads\\installer.iso');
 assert.equal(hostDefaults('linux','/home/tom').isoExample,'/home/tom/Downloads/installer.iso');
 assert.equal(hostDefaults('darwin','/Users/tom').isoExample,'/Users/tom/Downloads/installer.iso');
});
