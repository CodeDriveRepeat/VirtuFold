#!/usr/bin/env python3
"""Read-only local release evidence; run from repository root with Python 3.11+."""
import datetime, hashlib, json, struct, subprocess, uuid, zlib
from pathlib import Path


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def collect(root, artifact_root, output):
    output.mkdir(parents=True, exist_ok=True)
    lock_path = root / 'apps/desktop/package-lock.json'
    lock = json.loads(lock_path.read_text())
    packages = []
    for path, item in lock['packages'].items():
        if not path or item.get('dev'):
            continue
        metadata = json.loads((root / 'apps/desktop' / path / 'package.json').read_text())
        if metadata['version'] != item['version']: raise ValueError(f'Installed version mismatch: {path}')
        packages.append({'name': metadata['name'], 'SPDXID': f'SPDXRef-Package-{len(packages)}', 'versionInfo': item['version'], 'downloadLocation': item['resolved'], 'filesAnalyzed': False, 'licenseConcluded': 'NOASSERTION', 'licenseDeclared': metadata['license'], 'copyrightText': 'NOASSERTION', 'sourceInfo': 'Locked npm production set; not proof of shipped inclusion. Lock integrity: ' + item.get('integrity', 'not recorded')})
    sbom = {'spdxVersion': 'SPDX-2.3', 'dataLicense': 'CC0-1.0', 'SPDXID': 'SPDXRef-DOCUMENT', 'name': 'VirtuFold locked production npm inventory ONLY', 'documentNamespace': 'https://github.com/CodeDriveRepeat/VirtuFold/spdx/' + str(uuid.uuid4()), 'creationInfo': {'creators': ['Tool: virtufold-release-evidence-1'], 'created': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}, 'comment': 'Native runtimes, firmware, Node and OS packages EXCLUDED. Not a complete distribution SBOM.', 'packages': packages, 'relationships': [{'spdxElementId': 'SPDXRef-DOCUMENT', 'relationshipType': 'DESCRIBES', 'relatedSpdxElement': p['SPDXID']} for p in packages]}
    expected = json.loads((root / 'docs/research/v0.2/license-audit/artifact-inventory.json').read_text())
    hosted = json.loads((root / 'docs/research/v0.2/release-audit/hosted-metadata.json').read_text())
    assets = {p['name']: p for p in hosted['releases'][0]['assets']}
    checked = []
    for item in expected['artifacts']:
        path = artifact_root / item['artifact']
        actual = digest(path)
        if actual != item['sha256'] or actual != assets[path.name]['digest'].split(':')[1]: raise ValueError(f'Artifact digest mismatch: {path.name}')
        if path.stat().st_size != item['size'] or path.stat().st_size != assets[path.name]['size']: raise ValueError(f'Artifact size mismatch: {path.name}')
        result = {'name': path.name, 'sha256': actual, 'size': path.stat().st_size, 'matches_prior_inventory_and_github_draft_metadata': True}
        if path.suffix == '.exe':
            with path.open('rb') as stream:
                stream.seek(0x3c); pe = struct.unpack('<I', stream.read(4))[0]
                stream.seek(pe)
                if stream.read(4) != b'PE\0\0': raise ValueError('Invalid PE signature')
                stream.seek(pe + 24); magic = struct.unpack('<H', stream.read(2))[0]
                stream.seek(pe + 24 + (112 if magic == 0x20b else 96) + 32)
                offset, size = struct.unpack('<II', stream.read(8))
                result['authenticode_certificate_table_bytes'] = size
                result['signature_trust_verified'] = False
        if path.suffix == '.pkg':
            with path.open('rb') as stream:
                header = stream.read(28)
                magic, header_size, version, compressed, expanded, algorithm = struct.unpack('>IHHQQI', header)
                if magic != 0x78617221: raise ValueError('Invalid XAR signature')
                stream.seek(header_size); toc = zlib.decompress(stream.read(compressed))
                if len(toc) != expanded: raise ValueError('Invalid XAR expanded size')
                result['xar_signature_element_present'] = b'<signature' in toc
                result['signature_trust_verified'] = False
        checked.append(result)
    source_files = {str(p.relative_to(root)): digest(p) for p in root.rglob('*') if p.is_file() and not any(n in {'.git', 'node_modules', 'target', 'dist', 'installers', 'test-evidence', 'test-results', '__pycache__'} for n in p.relative_to(root).parts) and output not in p.parents}
    evidence = {'observed_at': sbom['creationInfo']['created'], 'scope': 'Local unsigned observation, NOT authenticated provenance/attestation', 'git_head': subprocess.run(['git', '-C', str(root), 'rev-parse', 'HEAD'], text=True, capture_output=True).stdout.strip() or None, 'source_state': 'dirty continuation; hashes identify observed files, not a reviewed release commit', 'source_files_sha256': source_files, 'artifacts': checked, 'release_approved': False}
    if len(packages) != 6 or len(checked) != 4: raise ValueError('Unexpected audit inventory counts')
    (output / 'npm.spdx.json').write_text(json.dumps(sbom, indent=2) + '\n')
    (output / 'observations.json').write_text(json.dumps(evidence, indent=2) + '\n')
    print('Verified four artifact hashes/sizes; wrote six-package partial SPDX inventory and unsigned source observations.')


if __name__ == '__main__':
    import sys
    collect(*(Path(p).resolve() for p in sys.argv[1:]))
