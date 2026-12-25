"""Root-only dpkg lifecycle guard. Embedded in maintainer scripts at build time.

Never imports or executes scripts from user homes. The root-owned /run gate
prevents cooperating launchers from starting between process scan and unpack.
"""
import errno
import json
import os
import re
import shutil
import stat
import sys
import tempfile
from pathlib import Path

GATE = Path('/run/virtufold-package-maintenance')
UUID = re.compile(r'^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$')


def process_identity(pid, proc=Path('/proc')):
    text = (proc / str(pid) / 'stat').read_text()
    fields = text[text.rfind(')') + 2:].split()
    return {'pid': int(pid), 'parent': int(fields[1]), 'start': fields[19]}


def transaction(proc=Path('/proc')):
    current = os.getppid()
    for _ in range(24):
        identity = process_identity(current, proc)
        executable = os.readlink(proc / str(current) / 'exe').removesuffix(' (deleted)')
        if executable == '/usr/bin/dpkg':
            if (proc / str(current)).stat().st_uid != 0:
                raise RuntimeError('The package transaction must be root-owned.')
            boot = (proc / 'sys/kernel/random/boot_id').read_text().strip()
            if not UUID.fullmatch(boot):
                raise RuntimeError('Cannot establish the package transaction boot identity.')
            return {'version': 1, 'pid': current, 'start': identity['start'], 'boot': boot}
        current = identity['parent']
        if current < 1:
            break
    raise RuntimeError('Run this guard only through dpkg maintainer scripts.')


def validate_gate(gate, expected_uid=0):
    info = gate.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != expected_uid or info.st_mode & 0o022:
        raise RuntimeError('Unsafe package maintenance gate; administrator recovery required.')
    if sorted(entry.name for entry in gate.iterdir()) != ['owner.json']:
        raise RuntimeError('Incomplete package maintenance gate; administrator recovery required.')
    file = gate / 'owner.json'
    info = file.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != expected_uid or info.st_nlink != 1 or info.st_mode & 0o022 or info.st_size > 4096:
        raise RuntimeError('Unsafe package transaction identity.')
    record = json.loads(file.read_text())
    if set(record) != {'version', 'pid', 'start', 'boot'} or record['version'] != 1 or type(record['pid']) is not int or record['pid'] < 1 or not re.fullmatch(r'\d+', record['start']) or not UUID.fullmatch(record['boot']):
        raise RuntimeError('Invalid package transaction identity.')
    return record


def same_transaction(left, right):
    return all(left[key] == right[key] for key in ('pid', 'start', 'boot'))


def active_products(proc=Path('/proc')):
    found = []
    for entry in proc.iterdir():
        if not entry.name.isdigit() or int(entry.name) == os.getpid():
            continue
        try:
            executable = os.readlink(entry / 'exe').removesuffix(' (deleted)')
            arguments = (entry / 'cmdline').read_bytes().split(b'\0')
        except FileNotFoundError:
            continue  # Exited processes and kernel threads have no executable.
        except PermissionError as error:
            raise RuntimeError('Cannot inspect every local account; package changes were refused.') from error
        base = Path(executable).name
        managed = executable.startswith('/opt/virtufold/') or '/.virtufold/application/releases/' in executable
        product_argument = any(b'/virtufold/' in arg.lower() and (b'/scripts/' in arg or b'/node' in arg) for arg in arguments)
        # Linux libvirt and direct-QEMU guests may use the distribution runtime.
        # Conservatively require all QEMU/swtpm guests to stop before replacing
        # package files; do not read user registries as root to infer ownership.
        if managed or product_argument or base.startswith('qemu-system-') or base in ('swtpm', 'swtpm_setup'):
            found.append({'pid': int(entry.name), 'executable': base})
    return found


def previous_transaction_alive(previous, proc):
    boot = (proc / 'sys/kernel/random/boot_id').read_text().strip()
    if not UUID.fullmatch(boot):
        raise RuntimeError('Cannot verify the previous package transaction boot identity.')
    if previous['boot'] != boot:
        return False
    try:
        current = process_identity(previous['pid'], proc)
    except FileNotFoundError:
        return False
    return current['start'] == previous['start']


def release(gate, owner, expected_uid=0, proc=Path('/proc')):
    if not gate.exists() and not gate.is_symlink():
        return
    previous = validate_gate(gate, expected_uid)
    if not same_transaction(previous, owner) and previous_transaction_alive(previous, proc):
        raise RuntimeError('Another live package transaction owns the maintenance gate.')
    (gate / 'owner.json').unlink()
    gate.rmdir()


def acquire(gate, owner, proc=Path('/proc'), expected_uid=0):
    if gate.exists() or gate.is_symlink():
        previous = validate_gate(gate, expected_uid)
        if not same_transaction(previous, owner):
            if previous_transaction_alive(previous, proc):
                raise RuntimeError('A different package transaction is still active.')
            release(gate, previous, expected_uid, proc)
    if not gate.exists():
        staging = Path(tempfile.mkdtemp(prefix='.virtufold-package-', dir=gate.parent))
        try:
            os.chmod(staging, 0o755)
            file = staging / 'owner.json'
            with file.open('x') as stream:
                json.dump(owner, stream)
                stream.flush()
                os.fsync(stream.fileno())
            os.chmod(file, 0o644)
            staging.rename(gate)
        finally:
            if staging.exists():
                shutil.rmtree(staging)
    try:
        processes = active_products(proc)
        if processes:
            raise RuntimeError('Quit every VirtuFold manager and shut down QEMU/TPM guests on all local accounts before changing the package (active PIDs: ' + ', '.join(str(item['pid']) for item in processes) + '). Guest files have not been changed.')
    except BaseException:
        release(gate, owner, expected_uid, proc)
        raise


def main():
    if os.geteuid() != 0 or len(sys.argv) != 2 or sys.argv[1] not in ('acquire', 'release'):
        raise RuntimeError('Root-only package lifecycle guard requires acquire or release.')
    owner = transaction()
    if sys.argv[1] == 'acquire':
        acquire(GATE, owner)
    else:
        release(GATE, owner)


if __name__ == '__main__':
    try:
        main()
    except BaseException as error:
        print('VirtuFold package maintenance: ' + str(error), file=sys.stderr)
        sys.exit(1)
