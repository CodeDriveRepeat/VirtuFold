"""Verify candidate inputs and assemble final publisher-signed release downloads."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import sys
import zipfile

REPO = Path(__file__).resolve().parents[4]
PLATFORMS = {('linux', 'x64'), ('win32', 'x64'), ('darwin', 'x64'), ('darwin', 'arm64')}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def read(file):
    return json.loads(Path(file).read_text(encoding='utf-8-sig'))


def write(file, value):
    Path(file).write_text(json.dumps(value, indent=2) + '\n')


def one(root, name):
    matches = list(Path(root).rglob(name))
    require(len(matches) == 1 and matches[0].is_file(), 'Expected exactly one ' + name)
    return matches[0]


def safe_file(root, relative):
    relative = PurePosixPath(relative.replace('\\', '/'))
    require(not relative.is_absolute() and '..' not in relative.parts and ':' not in str(relative), 'Unsafe artifact path')
    file = Path(root).joinpath(*relative.parts)
    require(file.is_file() and not file.is_symlink() and Path(root).resolve() in file.resolve().parents, 'Artifact escaped its directory')
    return file


def installer_name(version, platform, arch):
    require((platform, arch) in PLATFORMS, 'Unsupported installer platform')
    if platform == 'linux':
        debian = re.sub(r'-(alpha|beta|rc)\.', r'~\1', version)
        return f'virtufold_{debian}_amd64.deb'
    if platform == 'win32':
        return f'VirtuFold-{version}-Windows-x64.exe'
    return f'VirtuFold-{version}-macOS-{"x86_64" if arch == "x64" else "arm64"}.pkg'


def validate_run(run, artifacts, revision, repository):
    require(run.get('repository', {}).get('full_name') == repository, 'Wrong candidate repository')
    require(run.get('head_sha') == revision and run.get('head_branch') == 'main', 'Build and signing must use the same main commit')
    require(run.get('event') == 'workflow_dispatch' and run.get('conclusion') == 'success', 'Successful manual candidate build required')
    require(run.get('path') == '.github/workflows/alpha.yml', 'Unexpected candidate workflow')
    expected = {'VirtuFold-beta-candidate-' + host + '-' + revision for host in ['ubuntu-24.04', 'windows-2025', 'macos-15', 'macos-15-intel']}
    require({a['name'] for a in artifacts} == expected and len(artifacts) == 4 and all(not a['expired'] for a in artifacts), 'Four unexpired native candidate artifacts required')


def prepare(root, output, revision, platform, arch, source_archive, version):
    require(re.fullmatch(r'[a-f0-9]{40}|[a-f0-9]{64}', revision), 'Exact source revision required')
    record_path = one(root, 'build-observations.json')
    record = read(record_path)
    require((record['sourceRevision'], record['version'], record['platform'], record['architecture']) == (revision, version, platform, arch), 'Candidate identity mismatch')
    require(len(record['artifacts']) == 1, 'Expected one installer')
    item = record['artifacts'][0]
    installer = safe_file(record_path.parent, item['path'])
    require(installer.name == installer_name(version, platform, arch), 'Unexpected installer filename')
    require(digest(installer) == item['sha256'] and installer.stat().st_size == item['size'], 'Candidate installer digest mismatch')
    archive = one(root, 'source.tar.gz')
    require(digest(archive) == record['sourceArchiveSha256'] == digest(source_archive), 'Candidate source archive differs from trusted workflow source')
    docs_path = one(root, 'packaged-documentation.json')
    docs = read(docs_path)
    require(docs['sourceRevision'] == revision and docs['installerSha256'] == item['sha256'], 'Candidate documentation subject mismatch')
    output = Path(output)
    output.mkdir(parents=True, exist_ok=False)
    (output / 'payload').mkdir()
    (output / 'evidence').mkdir()
    shutil.copy2(installer, output / 'payload' / installer.name)
    for name, file in [('original-build-observations.json', record_path), ('original-packaged-documentation.json', docs_path), ('npm.spdx.json', record_path.parent / 'npm.spdx.json')]:
        shutil.copy2(file, output / 'evidence' / name)
    shutil.copy2(archive, output / 'source.tar.gz')
    updates = record.get('updates', [])
    require(isinstance(updates, list) and len(updates) <= 1, 'Invalid update artifact set')
    require(len(list(Path(root).rglob('*-update.tar.gz'))) == len(updates), 'Unrecorded update artifact')
    verified_updates = []
    for update in updates:
        require(platform in ('linux', 'win32'), 'Unsupported managed update platform')
        file = safe_file(record_path.parent, update['path'])
        require(file.name == f'VirtuFold-{version}-{platform}-{arch}-update.tar.gz', 'Unexpected update filename')
        require(digest(file) == update['sha256'] and file.stat().st_size == update['size'], 'Update archive digest mismatch')
        sidecar = safe_file(record_path.parent, update['path'] + '.manifest-sha256')
        require(re.fullmatch(r'[a-f0-9]{64}', update['manifestSha256']) and sidecar.read_text().strip() == update['manifestSha256'] and digest(sidecar) == update['sidecarSha256'], 'Update manifest sidecar mismatch')
        (output / 'updates').mkdir(exist_ok=True)
        shutil.copy2(file, output / 'updates' / file.name)
        shutil.copy2(sidecar, output / 'updates' / sidecar.name)
        verified_updates.append(dict(name=file.name, sha256=update['sha256'], manifestSha256=update['manifestSha256'], sidecarSha256=update['sidecarSha256']))
    write(output / 'input.json', dict(sourceRevision=revision, version=version, platform=platform, architecture=arch, installer=installer.name, inputSha256=item['sha256'], sourceArchiveSha256=digest(archive), updates=verified_updates))


def documentation(root):
    return {file.relative_to(root).as_posix(): digest(file) for file in Path(root).rglob('*') if file.is_file()}


def collect(root, output, revision, version, guides):
    inputs = list(Path(root).rglob('input.json'))
    require(len(inputs) == 4, 'Four prepared platforms required')
    expected_docs = documentation(guides)
    require(bool(expected_docs), 'Empty user guides')
    seen = set()
    output = Path(output)
    output.mkdir(parents=True, exist_ok=False)
    evidence = []
    archive_hash = None
    for file in inputs:
        stage, info = file.parent, read(file)
        identity = (info['platform'], info['architecture'])
        require(identity in PLATFORMS and identity not in seen, 'Duplicate or unsupported platform')
        seen.add(identity)
        require(info['sourceRevision'] == revision and info['version'] == version, 'Mixed release sources or versions')
        installer = safe_file(stage / 'payload', info['installer'])
        require(installer.name == installer_name(version, *identity), 'Unexpected final installer filename')
        sha = digest(installer)
        archive = stage / 'source.tar.gz'
        require(digest(archive) == info['sourceArchiveSha256'], 'Source archive changed')
        if archive_hash is None:
            archive_hash = digest(archive)
            shutil.copy2(archive, output / f'VirtuFold-{version}-Source.tar.gz')
        require(digest(archive) == archive_hash, 'Mixed source archives')
        if identity[0] != 'linux':
            signature = read(stage / 'signing.json')
            require(signature['sourceRevision'] == revision and signature['inputSha256'] == info['inputSha256'] and signature['sha256'] == sha, 'Signature evidence subject mismatch')
            if identity[0] == 'darwin':
                require(signature['kind'] == 'developer-id-notarized' and signature['status'] == 'Accepted' and signature['teamId'] == os.environ['APPLE_TEAM_ID'] and signature['submissionId'], 'Mac notarization/identity missing')
            else:
                require(signature['kind'] == 'authenticode' and signature['publisher'] == os.environ['WINDOWS_PUBLISHER_SUBJECT'] and signature['timestampVerified'], 'Windows publisher/timestamp missing')
            docs = read(one(stage / 'payload', 'packaged-documentation.json'))
            require(docs['sourceRevision'] == revision and docs['installerSha256'] == sha, 'Final documentation subject mismatch')
            evidence.append((stage / 'signing.json', '-'.join(identity) + '/signing.json'))
        else:
            require(sha == info['inputSha256'], 'Linux installer changed')
            docs = read(stage / 'evidence/original-packaged-documentation.json')
        require({item['path'].replace('\\', '/'): item['sha256'] for item in docs['files']} == expected_docs, 'Packaged guides differ from release source')
        name = f'virtufold_{version}_amd64.deb' if identity[0] == 'linux' else installer.name
        shutil.copy2(installer, output / name)
        updates = info.get('updates', [])
        original_updates = read(stage / 'evidence/original-build-observations.json').get('updates', [])
        require(isinstance(updates, list) and len(updates) <= 1 and len(updates) == len(original_updates), 'Missing or unexpected final update artifacts')
        require(len(list((stage / 'updates').glob('*-update.tar.gz'))) == len(updates), 'Unrecorded final update artifacts')
        for update in updates:
            require(identity[0] in ('linux', 'win32') and update['name'] == f'VirtuFold-{version}-{identity[0]}-{identity[1]}-update.tar.gz', 'Unexpected final update filename')
            require(any(Path(item['path']).name == update['name'] and all(item[key] == update[key] for key in ('sha256', 'manifestSha256', 'sidecarSha256')) for item in original_updates), 'Final update identity changed')
            file = safe_file(stage / 'updates', update['name'])
            sidecar = safe_file(stage / 'updates', update['name'] + '.manifest-sha256')
            require(digest(file) == update['sha256'] and digest(sidecar) == update['sidecarSha256'] and sidecar.read_text().strip() == update['manifestSha256'], 'Final update artifacts changed')
            shutil.copy2(file, output / file.name)
            shutil.copy2(sidecar, output / sidecar.name)
        prefix = '-'.join(identity)
        evidence.extend((p, prefix + '/' + p.name) for p in (stage / 'evidence').iterdir() if p.is_file())
        evidence.extend([(file, prefix + '/input.json')])
        if identity[0] != 'linux':
            evidence.append((one(stage / 'payload', 'packaged-documentation.json'), prefix + '/packaged-documentation.json'))
    require(seen == PLATFORMS, 'Incomplete release')
    with zipfile.ZipFile(output / f'VirtuFold-{version}-Build-Evidence.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
        for file, name in evidence:
            archive.write(file, 'Build-Evidence/' + name)
    with zipfile.ZipFile(output / f'VirtuFold-{version}-User-Guides.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
        for file in sorted(Path(guides).rglob('*')):
            if file.is_file():
                archive.write(file, 'User-Guides/' + file.relative_to(guides).as_posix())
    (output / 'SHA256SUMS.txt').write_text(''.join(digest(file) + '  ' + file.name + '\n' for file in sorted(output.iterdir()) if file.is_file()))


if __name__ == '__main__':
    command, *args = sys.argv[1:]
    version = read(REPO / 'apps/desktop/package.json')['version']
    if command == 'prepare':
        prepare(*args, version)
    elif command == 'collect':
        collect(*args, version, REPO / 'docs/user')
    else:
        raise ValueError('Unknown release artifact command')
