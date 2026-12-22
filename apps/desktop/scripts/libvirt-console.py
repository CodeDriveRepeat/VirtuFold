"""Owned libvirt graphics transport. No TCP listener, passwords or guest network."""
import json
import os
from pathlib import Path
import select
import socket
import sys
import uuid
import xml.etree.ElementTree as ET


def owned(conn, state, key):
    if str(uuid.UUID(key)) != key:
        raise ValueError('Invalid VM identity.')
    record = json.loads((state/'machines'/(key+'.json')).read_text())
    domain = conn.lookupByUUIDString(key)
    if record.get('id') != key or record.get('phase', 'ready') != 'ready' or record.get('name') != domain.name():
        raise ValueError('VM ownership requires recovery.')
    if not domain.isActive() or not domain.isPersistent():
        raise ValueError('Start the owned VM before connecting.')
    root = ET.fromstring(domain.XMLDesc(0))
    graphics = root.findall('devices/graphics')
    index = next((i for i, g in enumerate(graphics) if g.get('type') == 'vnc' and g.find('listen') is not None and g.find('listen').get('type') == 'none'), None)
    if index is None:
        raise ValueError('Shut down this VM and enable its browser console first.')
    # Domain IDs can be reused after a daemon restart. Bind links to the actual
    # QEMU UUID and kernel process start time, not only the libvirt numeric ID.
    matches = []
    for item in Path('/proc').iterdir():
        if not item.name.isdecimal():
            continue
        try:
            args = (item/'cmdline').read_bytes().split(b'\0')
            if b'-uuid' not in args or args[args.index(b'-uuid')+1].decode() != key:
                continue
            if 'qemu-system' not in Path(args[0].decode()).name:
                continue
            fields = (item/'stat').read_text().rsplit(')', 1)[1].split()
            matches.append(item.name+':'+fields[19])
        except (OSError, ValueError, IndexError, UnicodeError):
            continue
    if len(matches) != 1:
        raise ValueError('Cannot establish the exact running QEMU process identity.')
    generation = Path('/proc/sys/kernel/random/boot_id').read_text().strip()+':'+matches[0]
    return domain, index, generation


def main():
    import libvirt
    state = Path(os.environ.get('XDG_STATE_HOME', str(Path.home()/'.local/state')))/'virtufold'
    with libvirt.open('qemu:///system') as conn:
        domain, index, generation = owned(conn, state, sys.argv[2])
        if sys.argv[1] == 'describe':
            print(json.dumps(dict(id=sys.argv[2], generation=generation, transport='libvirt', password='')))
            return
        if sys.argv[1] != 'connect' or generation != sys.argv[3]:
            raise ValueError('The VM launch changed; reconnect with a new viewing link.')
        # Libvirt authorizes the already connected local Unix-domain graphics FD.
        # Its SKIPAUTH flag avoids an additional VNC password on this private FD;
        # it does not change domain XML, host auth policy or network listeners.
        fd = domain.openGraphicsFD(index, libvirt.VIR_DOMAIN_OPEN_GRAPHICS_SKIPAUTH)
        if owned(conn, state, sys.argv[2])[2] != generation:
            os.close(fd)
            raise ValueError('The VM launch changed while opening graphics.')
        graphics = socket.socket(fileno=fd)
        channel = socket.socket(fileno=3)
        print(json.dumps(dict(ready=True)), flush=True)
        try:
            while True:
                for source in select.select([graphics, channel], [], [], 30)[0]:
                    data = source.recv(65536)
                    if not data:
                        return
                    (channel if source is graphics else graphics).sendall(data)
        finally:
            graphics.close()
            channel.close()


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print('Libvirt console: '+str(error), file=sys.stderr)
        sys.exit(1)
