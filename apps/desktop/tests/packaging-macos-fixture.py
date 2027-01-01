"""Linux command fixtures for staging only; NOT native macOS qualification."""
import hashlib, os, shutil, subprocess, tempfile
from pathlib import Path

source = Path(__file__).resolve().parents[3] / 'native/sources/libslirp-4.9.8.tar.gz'
assert hashlib.sha256(source.read_bytes()).hexdigest() == '8e6419aba575d9b35a188ae3c1f2c4ba5140469100823561122bd890e5b94bae', 'Pinned libslirp archive differs'

with tempfile.TemporaryDirectory(prefix='virtufold-macos-fixture-') as temporary:
    root = Path(temporary)
    app = root / 'apps/desktop'
    for name in ['packaging', 'dist', 'scripts', 'tools', 'tests', 'stage', 'fake-bin', 'tmp', 'node_modules/ws', 'node_modules/node-pty', 'node_modules/@xmldom/xmldom']:
        (app / name).mkdir(parents=True, exist_ok=True)
    shutil.copy(Path(__file__).resolve().parents[1] / 'packaging/macos.sh', app / 'packaging/macos.sh')
    shutil.copy(Path(__file__).resolve().parents[1] / 'packaging/VirtuFold.icns', app / 'packaging/VirtuFold.icns')
    for name in ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.txt']:
        (app / 'dist' / name).write_text('fixture')
    (app / 'tools/PROVIDER_NOTICES.txt').write_text('fixture')
    (app / 'package.json').write_text('{"version":"0.3.0-beta.1"}')
    (app / 'scripts/stage-runtime.mjs').write_text('// fixture dependency staging boundary\n')
    (app / 'scripts/posix-runtime.mjs').write_text('// fixture manifest boundary only\n')
    (app / 'tests/packaged-shell.mjs').write_text('// fixture: no native PTY qualification\n')
    (app / 'tests/packaged-qemu.mjs').write_text('// fixture: no native QEMU smoke test performed\n')
    (app / 'stage/stale-marker').write_text('unrelated')
    (root / 'docs/user').mkdir(parents=True)
    prefix = root / 'prefix'
    (prefix / 'share/qemu').mkdir(parents=True)
    (prefix / 'bin').mkdir()
    (prefix / 'COPYING').write_text('fixture matched-runtime license')
    for name in ['qemu-system-x86_64', 'qemu-img', 'swtpm', 'swtpm_setup']:
        p = prefix / 'bin' / name
        p.write_text('#!/bin/sh\necho QEMU emulator version 11.2.0\n'); p.chmod(0o755)
    commands = {
        'uname': '#!/bin/sh\nif [ "$1" = -s ]; then echo Darwin; else echo arm64; fi\n',
        'brew': '#!/bin/sh\nif [ "$1" = --prefix ]; then echo "$FIXTURE_PREFIX"; fi\n',
        'cp': '#!/bin/sh\nif [ "${FAIL_COPY:-0}" = 1 ]; then exit 7; fi\nexec /bin/cp "$@"\n',
        'codesign': '#!/bin/sh\nexit 0\n',
        'install_name_tool': '#!/bin/sh\nexit 0\n',
        'otool': '#!/bin/sh\nexit 0\n',
        'dylibbundler': '#!/bin/sh\nwhile [ "$1" != -d ]; do shift; done\nshift\nprintf fixture > "$1/fixture.dylib"\n',
        'curl': '#!/bin/sh\nwhile [ "$1" != -o ]; do shift; done\nshift\nprintf fixture > "$1"\n',
        'pkgbuild': '#!/bin/sh\nshift\nroot=$1\nfor arg do output=$arg; done\nfind "$root" -type f | sed "s|$root/||" > "$output"\n',
    }
    for name, script in commands.items():
        p = app / 'fake-bin' / name; p.write_text(script); p.chmod(0o755)
    env = {**os.environ, 'PATH': str(app / 'fake-bin') + ':' + os.environ['PATH'], 'TMPDIR': str(app / 'tmp'), 'FIXTURE_PREFIX': str(prefix), 'VIRTUFOLD_MACOS_QEMU_PREFIX': str(prefix)}
    for failure in ['1', '0', '0']:
        result = subprocess.run(['bash', 'packaging/macos.sh'], cwd=app, env={**env, 'FAIL_COPY': failure}, capture_output=True, text=True)
        if (result.returncode != 0) != (failure == '1'): raise RuntimeError(result.stderr)
        if list((app / 'tmp').iterdir()): raise RuntimeError('owned stage leaked')
        if not (app / 'stage/stale-marker').exists(): raise RuntimeError('unrelated stage modified')
    packages = list((app / 'installers').glob('*/VirtuFold-0.3.0-beta.1-macOS-arm64.pkg'))
    if len(packages) != 2: raise RuntimeError('retry overwrote or lost outputs')
    if any('Resources/qemu/swtpm_setup' not in p.read_text() or 'Resources/qemu/swtpm' not in p.read_text() for p in packages): raise RuntimeError('TPM helpers missing from package')
    if any('stale-marker' in p.read_text() for p in packages): raise RuntimeError('stale stage contaminated payload')
    assert all('Resources/VirtuFold.icns' in p.read_text() for p in packages)
    print('PASS macOS command fixture: failed copy cleaned, two successful retries isolated; no stale file packaged')
