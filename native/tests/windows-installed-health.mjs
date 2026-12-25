// Exercise the newly installed candidate with an empty, ordinary-user profile.
import assert from 'node:assert/strict';
import path from 'node:path';
import {installedApplication,checkApplicationHealth} from '../../apps/desktop/scripts/update-management.mjs';
assert.equal(process.platform,'win32');
const base=process.argv[2];assert.ok(base&&path.isAbsolute(base));
assert.equal(path.resolve(await installedApplication({base})),path.resolve(base));
await checkApplicationHealth(base,{backend:'direct',timeoutMs:90000});
console.log('Fresh installed candidate passed frontend and host-inventory readiness.');
