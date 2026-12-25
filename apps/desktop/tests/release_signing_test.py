"""Credential-free policy, provenance, launcher and disposable-key regression tests."""
import copy
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

REPO = Path(__file__).resolve().parents[3]
SCRIPTS = REPO / 'apps/desktop/packaging/signing'
spec = importlib.util.spec_from_file_location('signing', SCRIPTS / 'artifacts.py')
signing = importlib.util.module_from_spec(spec)
spec.loader.exec_module(signing)
REVISION = 'a' * 64
VERSION = '0.3.8-beta.3'


class ArtifactTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / 'trusted-source.tar.gz'
        self.source.write_bytes(b'trusted source fixture')
        self.guides = self.root / 'guides'
        self.guides.mkdir()
        (self.guides / 'en.md').write_text('fixture user guide')
        self.docs = [{'path': 'en.md', 'sha256': signing.digest(self.guides / 'en.md')}]
        self.previous = dict(os.environ)
        self.addCleanup(lambda: (os.environ.clear(), os.environ.update(self.previous)))
        os.environ.update(APPLE_TEAM_ID='TESTTEAM01', WINDOWS_PUBLISHER_SUBJECT='CN=Fixture publisher')

    def candidate(self, platform='linux', arch='x64'):
        root = self.root / ('candidate-' + platform + arch)
        root.mkdir()
        name = {'linux': f'virtufold_0.3.8~beta3_amd64.deb', 'win32': f'VirtuFold-{VERSION}-Windows-x64.exe', 'darwin': f'VirtuFold-{VERSION}-macOS-{"arm64" if arch == "arm64" else "x86_64"}.pkg'}[platform]
        installer = root / name
        installer.write_bytes(b'unsigned installer fixture')
        shutil.copy2(self.source, root / 'source.tar.gz')
        updates = []
        if platform in ('linux', 'win32'):
            update = root / f'VirtuFold-{VERSION}-{platform}-{arch}-update.tar.gz'
            update.write_bytes(b'local application update archive fixture')
            sidecar = root / (update.name + '.manifest-sha256')
            sidecar.write_text('c' * 64 + '\n')
            updates.append(dict(path=update.name, size=update.stat().st_size, sha256=signing.digest(update), manifestSha256='c' * 64, sidecarSha256=signing.digest(sidecar)))
        signing.write(root / 'build-observations.json', dict(sourceRevision=REVISION, version=VERSION, platform=platform, architecture=arch, sourceArchiveSha256=signing.digest(self.source), artifacts=[dict(path=installer.name, size=installer.stat().st_size, sha256=signing.digest(installer))], updates=updates))
        signing.write(root / 'packaged-documentation.json', dict(sourceRevision=REVISION, installerSha256=signing.digest(installer), files=self.docs))
        signing.write(root / 'npm.spdx.json', {'fixture': True})
        return root

    def stages(self):
        root = self.root / 'stages'
        root.mkdir()
        for platform, arch in signing.PLATFORMS:
            output = root / (platform + '-' + arch)
            signing.prepare(self.candidate(platform, arch), output, REVISION, platform, arch, self.source, VERSION)
            if platform == 'linux':
                continue
            info = signing.read(output / 'input.json')
            installer = output / 'payload' / info['installer']
            installer.write_bytes(installer.read_bytes() + b' signed fixture')
            signature = dict(sourceRevision=REVISION, inputSha256=info['inputSha256'], sha256=signing.digest(installer))
            signature.update(dict(kind='developer-id-notarized', status='Accepted', teamId='TESTTEAM01', submissionId='fixture-id') if platform == 'darwin' else dict(kind='authenticode', publisher='CN=Fixture publisher', timestampVerified=True))
            signing.write(output / 'signing.json', signature)
            signing.write(output / 'payload/packaged-documentation.json', dict(sourceRevision=REVISION, installerSha256=signing.digest(installer), files=self.docs))
        return root

    def test_candidate_run_requires_same_main_commit_and_four_native_artifacts(self):
        run = dict(repository={'full_name': 'owner/repo'}, head_sha=REVISION, head_branch='main', event='workflow_dispatch', conclusion='success', path='.github/workflows/alpha.yml')
        artifacts = [dict(name=f'VirtuFold-beta-candidate-{host}-{REVISION}', expired=False) for host in ['ubuntu-24.04', 'windows-2025', 'macos-15', 'macos-15-intel']]
        signing.validate_run(run, artifacts, REVISION, 'owner/repo')
        for key, value in [('head_sha', 'b'*64), ('head_branch', 'untrusted'), ('event', 'pull_request'), ('conclusion', 'failure'), ('path', '.github/workflows/other.yml')]:
            changed = copy.deepcopy(run); changed[key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                signing.validate_run(changed, artifacts, REVISION, 'owner/repo')
        with self.assertRaises(ValueError):
            signing.validate_run(run, artifacts[:-1], REVISION, 'owner/repo')
        artifacts[0]['expired'] = True
        with self.assertRaises(ValueError):
            signing.validate_run(run, artifacts, REVISION, 'owner/repo')

    def test_prepare_rejects_different_source_archive(self):
        root = self.candidate()
        (root/'source.tar.gz').write_bytes(b'unrelated source')
        with self.assertRaisesRegex(ValueError, 'source archive'):
            signing.prepare(root, self.root/'stage', REVISION, 'linux', 'x64', self.source, VERSION)

    def test_prepare_rejects_unexpected_filename(self):
        root = self.candidate()
        path = next(root.glob('*.deb'))
        path.rename(root/'unexpected.deb')
        record = signing.read(root/'build-observations.json');record['artifacts'][0]['path']='unexpected.deb'
        signing.write(root/'build-observations.json',record)
        with self.assertRaisesRegex(ValueError, 'filename'):
            signing.prepare(root, self.root/'stage', REVISION, 'linux', 'x64', self.source, VERSION)

    def test_prepare_rejects_tampered_installer(self):
        root = self.candidate()
        next(root.glob('*.deb')).write_bytes(b'tampered')
        with self.assertRaisesRegex(ValueError, 'digest'):
            signing.prepare(root, self.root/'stage', REVISION, 'linux', 'x64', self.source, VERSION)

    def test_prepare_rejects_wrong_source_and_escaping_paths(self):
        root = self.candidate()
        record = signing.read(root/'build-observations.json')
        record['artifacts'][0]['path'] = '../escape.deb'
        signing.write(root/'build-observations.json', record)
        with self.assertRaisesRegex(ValueError, 'Unsafe'):
            signing.prepare(root, self.root/'stage', REVISION, 'linux', 'x64', self.source, VERSION)
        record['artifacts'][0]['path'] = next(root.glob('*.deb')).name
        record['sourceRevision'] = 'b'*64
        signing.write(root/'build-observations.json', record)
        with self.assertRaisesRegex(ValueError, 'identity'):
            signing.prepare(root, self.root/'stage', REVISION, 'linux', 'x64', self.source, VERSION)

    def test_collect_binds_all_platforms_and_final_documentation_to_manifest(self):
        stages = self.stages()
        output = self.root/'release'
        signing.collect(stages, output, REVISION, VERSION, self.guides)
        lines = (output/'SHA256SUMS.txt').read_text().splitlines()
        self.assertEqual(len(lines), 11)
        for line in lines:
            sha, name = line.split('  ')
            self.assertEqual(sha, signing.digest(output/name))

    def test_prepare_rejects_changed_update_archive_or_unrecorded_updates(self):
        root = self.candidate()
        archive = next(root.glob('*-update.tar.gz'))
        archive.write_bytes(b'tampered update archive')
        with self.assertRaisesRegex(ValueError, 'Update archive digest'):
            signing.prepare(root, self.root/'stage', REVISION, 'linux', 'x64', self.source, VERSION)
        record = signing.read(root/'build-observations.json');record['updates'] = []
        signing.write(root/'build-observations.json', record)
        with self.assertRaisesRegex(ValueError, 'Unrecorded update'):
            signing.prepare(root, self.root/'other-stage', REVISION, 'linux', 'x64', self.source, VERSION)

    def test_collect_rejects_changed_update_manifest_sidecar(self):
        stages = self.stages()
        next((stages/'win32-x64/updates').glob('*.manifest-sha256')).write_text('d' * 64 + '\n')
        with self.assertRaisesRegex(ValueError, 'update artifacts changed'):
            signing.collect(stages, self.root/'release', REVISION, VERSION, self.guides)

    def test_collect_rejects_nonaccepted_notarization(self):
        stages = self.stages()
        path = stages/'darwin-x64/signing.json'
        record = signing.read(path);record['status'] = 'Invalid';signing.write(path, record)
        with self.assertRaisesRegex(ValueError, 'notarization'):
            signing.collect(stages, self.root/'release', REVISION, VERSION, self.guides)

    def test_collect_rejects_changed_payload(self):
        stages = self.stages()
        next((stages/'win32-x64/payload').glob('*.exe')).write_bytes(b'tampered signed file')
        with self.assertRaisesRegex(ValueError, 'subject'):
            signing.collect(stages, self.root/'release', REVISION, VERSION, self.guides)

    def test_collect_rejects_wrong_apple_team(self):
        stages = self.stages()
        os.environ['APPLE_TEAM_ID'] = 'OTHERTEAM1'
        with self.assertRaisesRegex(ValueError, 'identity'):
            signing.collect(stages, self.root/'release', REVISION, VERSION, self.guides)

    def test_collect_rejects_different_publisher(self):
        stages = self.stages()
        os.environ['WINDOWS_PUBLISHER_SUBJECT'] = 'CN=Another publisher'
        with self.assertRaisesRegex(ValueError, 'publisher'):
            signing.collect(stages, self.root/'release', REVISION, VERSION, self.guides)

    def test_collect_rejects_changed_guides(self):
        stages = self.stages()
        (self.guides/'en.md').write_text('different guide')
        with self.assertRaisesRegex(ValueError, 'guides'):
            signing.collect(stages, self.root/'release', REVISION, VERSION, self.guides)


class NativeHelperTests(unittest.TestCase):
    def test_missing_mac_credentials_fail_before_keychain_or_package_access(self):
        with tempfile.TemporaryDirectory() as temporary:
            root=Path(temporary);uname=root/'uname';uname.write_text('#!/bin/sh\necho Darwin\n');uname.chmod(0o755)
            env={**os.environ,'PATH':str(root)+os.pathsep+os.environ['PATH']}
            for name in ['MACOS_CERTIFICATES_P12_BASE64','MACOS_CERTIFICATES_PASSWORD','APPLE_NOTARY_KEY_P8_BASE64']:
                env.pop(name,None)
            result=subprocess.run(['bash',str(SCRIPTS/'macos.sh'),str(root/'no-package')],env=env,capture_output=True,text=True)
            self.assertNotEqual(result.returncode,0)
            self.assertIn('Missing signing setting: MACOS_CERTIFICATES_P12_BASE64',result.stderr)
            self.assertFalse(list(root.glob('virtufold-signing.*')))

    @unittest.skipUnless(shutil.which('cc'), 'C compiler required')
    def test_launcher_preserves_resources_arguments_and_exit_status(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary);headers=root/'include/mach-o';headers.mkdir(parents=True)
            (headers/'dyld.h').write_text('#include <stdint.h>\n#include <string.h>\n#include <stdlib.h>\nstatic int _NSGetExecutablePath(char *p,uint32_t *n){const char *v=getenv("VF_FIXTURE_EXECUTABLE");size_t size=strlen(v)+1;if(size>*n)return -1;memcpy(p,v,size);return 0;}\n')
            app=root/'Example App.app/Contents';(app/'MacOS').mkdir(parents=True);(app/'Resources').mkdir()
            launcher=app/'MacOS/VirtuFold'
            subprocess.run(['cc','-D_XOPEN_SOURCE=700','-Wall','-Wextra','-Werror','-I'+str(root/'include'),str(SCRIPTS/'launcher.c'),'-o',str(launcher)],check=True,capture_output=True)
            node=app/'Resources/node';node.write_text('#!/usr/bin/env python3\nimport os,sys,json\nprint(json.dumps([os.getcwd(),sys.argv[1:]]))\nsys.exit(17)\n');node.chmod(0o755)
            result=subprocess.run([str(launcher),'--port','9000','with spaces'],env={**os.environ,'VF_FIXTURE_EXECUTABLE':str(launcher)},capture_output=True,text=True)
            self.assertEqual(result.returncode,17,result.stderr)
            self.assertEqual(json.loads(result.stdout),[str(app/'Resources'),['scripts/serve.mjs','--port','9000','with spaces']])

    @unittest.skipUnless(shutil.which('gpg') and shutil.which('gpgconf'), 'GnuPG required')
    def test_checksum_signing_with_disposable_key_and_tampering(self):
        with tempfile.TemporaryDirectory() as temporary:
            root=Path(temporary);home=root/'keygen';home.mkdir(mode=0o700);release=root/'release';release.mkdir()
            env={**os.environ,'GNUPGHOME':str(home)}
            def gpg(*args,**kwargs):return subprocess.run(['gpg','--batch',*args],env=env,check=True,capture_output=True,**kwargs)
            gpg('--pinentry-mode','loopback','--passphrase','fixture-passphrase','--quick-generate-key','VirtuFold fixture <fixture@example.invalid>','ed25519','sign','0')
            fingerprint=next(line.split(':')[9] for line in gpg('--with-colons','--list-secret-keys').stdout.decode().splitlines() if line.startswith('fpr:'))
            private=gpg('--pinentry-mode','loopback','--passphrase','fixture-passphrase','--armor','--export-secret-keys',fingerprint).stdout.decode()
            (release/'fixture.deb').write_bytes(b'package fixture')
            (release/'SHA256SUMS.txt').write_text(signing.digest(release/'fixture.deb')+'  fixture.deb\n')
            sign_env={**os.environ,'RUNNER_TEMP':str(root),'RELEASE_GPG_PRIVATE_KEY_ASC':private,'RELEASE_GPG_PASSPHRASE':'fixture-passphrase','RELEASE_GPG_FINGERPRINT':fingerprint}
            subprocess.run(['bash',str(SCRIPTS/'checksums.sh'),str(release)],env=sign_env,check=True,capture_output=True)
            self.assertFalse(list(root.glob('virtufold-gpg.*')), 'Temporary signing keyring must be removed')
            gpg('--verify',str(release/'SHA256SUMS.txt.asc'),str(release/'SHA256SUMS.txt'))
            (release/'SHA256SUMS.txt').write_text('tampered manifest')
            bad=subprocess.run(['gpg','--batch','--verify',str(release/'SHA256SUMS.txt.asc'),str(release/'SHA256SUMS.txt')],env=env,capture_output=True)
            self.assertNotEqual(bad.returncode,0)
            subprocess.run(['gpgconf','--kill','gpg-agent'],env=env,check=True)


if __name__ == '__main__':
    unittest.main()
