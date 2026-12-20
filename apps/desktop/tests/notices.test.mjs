import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateNotices } from '../scripts/notices.mjs';

test('notices retain exact dependency terms and reject missing terms or mismatched installs', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'virtufold-notices-'));
  try {
    const root = join(temp, 'apps/desktop');
    const pkg = join(root, 'node_modules/example');
    await mkdir(pkg, { recursive: true });
    await writeFile(join(temp, 'LICENSE'), 'Apache-2.0 project terms');
    await writeFile(join(temp, 'NOTICE'), 'Project attribution');
    await writeFile(join(root, 'package-lock.json'), JSON.stringify({ packages: { '': {}, 'node_modules/example': { version: '1.0.0' } } }));
    await writeFile(join(pkg, 'package.json'), JSON.stringify({ name: 'example', version: '1.0.0', license: 'MIT' }));
    await assert.rejects(generateNotices(root), /Missing license text/);
    await writeFile(join(pkg, 'LICENSE'), 'Copyright Example\nPermission terms');
    assert.equal((await generateNotices(root))[0].version, '1.0.0');
    assert.match(await readFile(join(root, 'dist/THIRD_PARTY_NOTICES.txt'), 'utf8'), /Copyright Example\nPermission terms/);
    assert.equal(await readFile(join(root, 'dist/LICENSE'), 'utf8'), 'Apache-2.0 project terms');
    await writeFile(join(pkg, 'package.json'), JSON.stringify({ name: 'example', version: '2.0.0', license: 'MIT' }));
    await assert.rejects(generateNotices(root), /Version mismatch/);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
