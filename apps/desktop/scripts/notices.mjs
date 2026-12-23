import { readFile, readdir, mkdir, writeFile, copyFile, cp } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function generateNotices(root) {
  const lock = JSON.parse(await readFile(join(root, 'package-lock.json'), 'utf8'));
  const packages = [];
  const texts = ['Third-party notices for the locked production npm dependency set.\nThis conservative set includes retired Tauri dependencies; it is not a native runtime SBOM.'];
  for (const [path, pinned] of Object.entries(lock.packages)) {
    if (!path || pinned.dev || pinned.optional) continue;
    const dir = join(root, path);
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    if (pkg.version !== pinned.version) throw new Error(`Version mismatch: ${path}`);
    if(pkg.name==='ssh2'&&pkg.version==='2.0.0'&&pkg.licenses?.length===1)pkg.license=pkg.licenses[0].type;
    if (typeof pkg.license !== 'string' || !pkg.license) throw new Error(`Missing license: ${path}`);
    const files = (await readdir(dir)).filter(name => /^LICENSE(?:[-.]|$)/i.test(name) && !name.endsWith('.spdx')).sort();
    let licenses = await Promise.all(files.map(name => readFile(join(dir, name), 'utf8')));
    if (!licenses.length && pkg.name === '@tauri-apps/plugin-store' && pkg.version === '2.5.1') {
      // The npm package contains only SPDX metadata; retain its matching upstream terms too.
      licenses = await Promise.all(['MIT', 'APACHE'].map(name => readFile(join(root, '../../licenses/third-party', `tauri-plugin-store-2.5.1-LICENSE-${name}`), 'utf8')));
      licenses.unshift(await readFile(join(dir, 'LICENSE.spdx'), 'utf8'));
    }
    if (pkg.name === '@novnc/novnc' && pkg.version === '1.7.0') {
      const licenseNames=(await readdir(join(dir,'docs'))).filter(name=>name.startsWith('LICENSE.'));
      licenses=await Promise.all(licenseNames.map(name=>readFile(join(dir,'docs',name),'utf8')));
      await cp(dir,join(root,'dist/third-party-sources/noVNC'),{recursive:true});
    }
    if (!licenses.length || licenses.some(text => !text.trim())) throw new Error(`Missing license text: ${path}`);
    packages.push({ name: pkg.name, version: pkg.version, license: pkg.license, resolved: pinned.resolved, integrity: pinned.integrity });
    texts.push(`\n===== ${pkg.name} ${pkg.version} (${pkg.license}) =====\n${licenses.join('\n')}`);
  }
  await mkdir(join(root, 'dist'), { recursive: true });
  await writeFile(join(root, 'dist/THIRD_PARTY_NOTICES.txt'), texts.join('\n') + '\n');
  await writeFile(join(root, 'dist/npm-dependencies.json'), JSON.stringify({ scope: 'locked non-optional production npm packages; optional SSH acceleration and native components excluded', packages }, null, 2) + '\n');
  await copyFile(join(root, '../../LICENSE'), join(root, 'dist/LICENSE'));
  await copyFile(join(root, '../../NOTICE'), join(root, 'dist/NOTICE'));
  return packages;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await generateNotices(process.cwd());
}
