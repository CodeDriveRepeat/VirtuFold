"""Read only selected logs from an exact-owned, stopped acceptance disk.

Requires the isolated dissect.hypervisor/volume/ntfs inspection environment.
Never mounts a host volume, executes guest files or opens an existing user VM.
"""
import json
import re
import sys
from pathlib import Path
from dissect.hypervisor.disk.qcow2 import QCow2
from dissect.volume.disk import Disk
from dissect.ntfs import NTFS

repository = Path(__file__).resolve().parents[2]
evidence = Path(sys.argv[1]).resolve()
assert evidence.parent == repository / 'apps' / 'desktop' / 'test-evidence'
assert re.fullmatch(r'windows11-[a-f0-9-]{36}', evidence.name)
assert json.loads((evidence / 'identity.json').read_text())['id'] == sys.argv[2]
assert not (evidence / 'NVChip.lock').exists(), 'Stop the owned test guest first'
image = evidence / 'disk.qcow2'
assert image.is_file() and not image.is_symlink()
secret = json.loads((evidence / 'credentials.private.json').read_text())['password']
def redact(text):
    text = text.replace(secret, '<redacted>')
    text = re.sub(r'http://10\.0\.2\.2:\d+/[a-f0-9]{64}', '<private callback>', text)
    return re.sub(r'(?is)<Password>.*?</Password>', '<Password>REDACTED</Password>', text)

with image.open('rb') as handle:
    disk = Disk(QCow2(handle).open())
    for partition in disk.partitions:
        stream = partition.open()
        magic = stream.read(11)
        print(json.dumps({'partition': partition.number, 'name': partition.name, 'magic': magic.hex()}))
        if b'-FVE-FS-' in magic:
            print(json.dumps({'partition': partition.number, 'status': 'Encrypted volume; offline inspection skipped'}))
            continue
        try:
            filesystem = NTFS(partition.open())
        except Exception as error:
            print(json.dumps({'partition': partition.number, 'status': type(error).__name__}))
            continue
        print(json.dumps({'rootDirectories': list(filesystem.mft.root.listdir(ignore_dos=True))[:25]}))
        for name in [
            'Windows/Panther/setuperr.log',
            'Windows/Panther/UnattendGC/setuperr.log',
            'Windows/Panther/UnattendGC/setupact.log',
            'Windows/Panther/setupact.log',
            'ProgramData/VirtuFoldAcceptance/guest-report.json',
            'ProgramData/VirtuFoldAcceptance/bootstrap-status.log',
        ]:
            try:
                data = filesystem.mft.get(name).open().read(8 * 1024 * 1024)
            except Exception as error:
                print(json.dumps({'file': name, 'status': type(error).__name__}))
                continue
            encoding = 'utf-16' if data[:2] in [b'\xff\xfe', b'\xfe\xff'] else 'utf-8-sig'
            text = redact(data.decode(encoding, errors='replace'))
            lines = text.splitlines()
            print(json.dumps({'file': name, 'bytes': len(data), 'tail': lines[-35:]}, ensure_ascii=True))
