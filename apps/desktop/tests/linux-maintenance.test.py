"""Fixture-only tests: never writes /run or inspects real users as root."""
import importlib.util
import json
import os
import tempfile
import unittest
from pathlib import Path
spec = importlib.util.spec_from_file_location('guard', Path(__file__).parents[1] / 'packaging/linux-maintenance.py')
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)
BOOT = '12345678-1234-4321-8765-123456789abc'


class PackageMaintenance(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.proc = self.root / 'proc'
        (self.proc / 'sys/kernel/random').mkdir(parents=True)
        (self.proc / 'sys/kernel/random/boot_id').write_text(BOOT)
        self.gate = self.root / 'gate'
        self.owner = {'version': 1, 'pid': 99, 'start': '123', 'boot': BOOT}

    def tearDown(self):
        self.temporary.cleanup()

    def process(self, pid, executable):
        directory = self.proc / str(pid)
        directory.mkdir()
        (directory / 'exe').symlink_to(executable)
        (directory / 'cmdline').write_bytes(b'')
        return directory

    def acquire(self, owner=None):
        guard.acquire(self.gate, owner or self.owner, self.proc, expected_uid=os.getuid())

    def test_gate_remains_until_same_transaction_releases(self):
        self.acquire()
        self.assertEqual(guard.validate_gate(self.gate, os.getuid()), self.owner)
        self.acquire()
        guard.release(self.gate, self.owner, os.getuid())
        self.assertFalse(self.gate.exists())

    def test_system_qemu_and_other_account_overlay_manager_block(self):
        for executable in ['/opt/virtufold/node', '/usr/bin/qemu-system-x86_64', '/usr/bin/swtpm', '/home/another/.virtufold/application/releases/id/node', '/opt/virtufold/node (deleted)']:
            with self.subTest(executable=executable):
                process = self.process(123, executable)
                try:
                    with self.assertRaisesRegex(RuntimeError, 'all local accounts'):
                        self.acquire()
                    self.assertFalse(self.gate.exists())
                    self.assertTrue(process.exists())
                finally:
                    (process / 'exe').unlink()
                    (process / 'cmdline').unlink()
                    process.rmdir()

    def test_dead_transaction_replaced_but_live_owner_preserved(self):
        self.acquire()
        replacement = {**self.owner, 'pid': 100, 'start': '456'}
        process = self.process(99, '/usr/bin/dpkg')
        (process / 'stat').write_text('99 (dpkg) ' + ' '.join(['S', '1'] + ['0'] * 17 + ['123']))
        with self.assertRaisesRegex(RuntimeError, 'still active'):
            self.acquire(replacement)
        for name in ['stat', 'exe', 'cmdline']:
            (process / name).unlink()
        process.rmdir()
        self.acquire(replacement)
        self.assertEqual(guard.validate_gate(self.gate, os.getuid()), replacement)

    def test_unsafe_metadata_preserved_for_administrator(self):
        self.acquire()
        owner = self.gate / 'owner.json'
        owner.chmod(0o666)
        with self.assertRaisesRegex(RuntimeError, 'Unsafe'):
            self.acquire()
        owner.chmod(0o644)
        owner.unlink()
        outside = self.root / 'outside'
        outside.write_text(json.dumps(self.owner))
        owner.symlink_to(outside)
        with self.assertRaisesRegex(RuntimeError, 'Unsafe'):
            self.acquire()
        self.assertEqual(json.loads(outside.read_text()), self.owner)

    def test_configure_can_finish_prior_dead_unpack_transaction_but_not_live_one(self):
        self.acquire()
        configure = {**self.owner, 'pid': 100, 'start': '456'}
        process = self.process(99, '/usr/bin/dpkg')
        (process / 'stat').write_text('99 (dpkg) ' + ' '.join(['S', '1'] + ['0'] * 17 + ['123']))
        with self.assertRaisesRegex(RuntimeError, 'live package transaction'):
            guard.release(self.gate, configure, os.getuid(), self.proc)
        self.assertTrue(self.gate.exists())
        for name in ['stat', 'exe', 'cmdline']:
            (process / name).unlink()
        process.rmdir()
        guard.release(self.gate, configure, os.getuid(), self.proc)
        self.assertFalse(self.gate.exists())

    def test_dangling_gate_symlink_is_not_silently_released(self):
        self.gate.symlink_to(self.root / 'missing')
        with self.assertRaisesRegex(RuntimeError, 'Unsafe'):
            guard.release(self.gate, self.owner, os.getuid(), self.proc)
        self.assertTrue(self.gate.is_symlink())


if __name__ == '__main__':
    unittest.main()
