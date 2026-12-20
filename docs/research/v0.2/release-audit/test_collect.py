import json
import tempfile
import unittest
from pathlib import Path
import collect


class EvidenceBoundary(unittest.TestCase):
    def test_mismatched_artifact_is_rejected_before_evidence_is_written(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            desktop = root / 'apps/desktop'
            package = desktop / 'node_modules/example'
            package.mkdir(parents=True)
            (package / 'package.json').write_text(json.dumps({'name': 'example', 'version': '1', 'license': 'MIT'}))
            (desktop / 'package-lock.json').write_text(json.dumps({'packages': {'node_modules/example': {'version': '1', 'resolved': 'https://example.invalid/source'}}}))
            research = root / 'docs/research/v0.2'
            (research / 'license-audit').mkdir(parents=True)
            (research / 'release-audit').mkdir()
            expected = {'artifact': 'artifact.deb', 'sha256': '0' * 64, 'size': 5}
            (research / 'license-audit/artifact-inventory.json').write_text(json.dumps({'artifacts': [expected]}))
            (research / 'release-audit/hosted-metadata.json').write_text(json.dumps({'releases': [{'assets': [{'name': 'artifact.deb', 'digest': 'sha256:' + '0' * 64, 'size': 5}]}]}))
            (root / 'artifact.deb').write_bytes(b'other')
            with self.assertRaises(ValueError):
                collect.collect(root, root, root / 'result')
            self.assertFalse((root / 'result/observations.json').exists())


if __name__ == '__main__':
    unittest.main()
