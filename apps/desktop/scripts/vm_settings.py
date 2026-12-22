"""Stopped, owned libvirt VM settings; no host connection is opened on import."""
import json
import uuid
from xml.etree import ElementTree as ET


def memory_bytes(element):
    units = {'b': 1, 'bytes': 1, 'KB': 1000, 'k': 1024, 'KiB': 1024,
             'MB': 1000**2, 'M': 1024**2, 'MiB': 1024**2,
             'GB': 1000**3, 'G': 1024**3, 'GiB': 1024**3}
    return int(element.text) * units[element.get('unit', 'KiB')]


def apply(conn, state, data, api):
    key = str(uuid.UUID(data['id']))
    if key != data['id']:
        raise ValueError('Invalid VM identity.')
    record = json.loads((state/'machines'/(key+'.json')).read_text())
    if record.get('id') != key or record.get('phase', 'ready') != 'ready':
        raise ValueError('VM ownership or operation state requires recovery.')
    domain = conn.lookupByUUIDString(key)

    def check_stopped():
        if domain.UUIDString() != key or domain.name() != record['name']:
            raise ValueError('VM identity changed.')
        if not domain.isPersistent() or domain.isActive() or domain.state()[0] != api.VIR_DOMAIN_SHUTOFF:
            raise ValueError('Shut down the owned persistent VM before changing settings.')

    check_stopped()
    # Preserve private XML fields when redefining; never return/log this XML.
    root = ET.fromstring(domain.XMLDesc(api.VIR_DOMAIN_XML_INACTIVE | api.VIR_DOMAIN_XML_SECURE))
    if root.findtext('uuid') != key or root.findtext('name') != record['name']:
        raise ValueError('VM XML identity changed.')
    action = data['action']
    if action == 'configure':
        if set(data) != {'id', 'action', 'cpu', 'ram'}:
            raise NotImplementedError('Linux settings currently support CPU and memory only.')
        cpu, ram = data['cpu'], data['ram']
        if type(cpu) is not int or not 1 <= cpu <= 16 or type(ram) is not int or not 512 <= ram <= 32768:
            raise ValueError('Choose 1 to 16 CPUs and 512 to 32768 MiB memory.')
        vcpu, memory = root.find('vcpu'), root.find('memory')
        if vcpu is None or memory is None:
            raise ValueError('VM CPU or memory configuration is missing; inspect the host definition.')
        if int(vcpu.text) != cpu and any(root.find(p) is not None for p in ('cpu/topology', 'cpu/numa', 'vcpus', 'cputune')):
            raise NotImplementedError('Custom CPU topology or tuning must be edited with a compatible host tool.')
        if memory_bytes(memory) != ram * 1024**2 and any(root.find(p) is not None for p in ('cpu/numa', 'numatune', 'memtune', 'devices/memory')):
            raise NotImplementedError('Custom memory tuning or memory devices require a compatible host tool.')
        maximum = root.find('maxMemory')
        if maximum is not None and memory_bytes(maximum) < ram * 1024**2:
            raise ValueError('Memory exceeds the VM maximum memory setting.')
        vcpu.text = str(cpu)
        if 'current' in vcpu.attrib:
            vcpu.set('current', str(cpu))
        memory.set('unit', 'MiB')
        memory.text = str(ram)
        current = root.find('currentMemory')
        if current is not None:
            current.set('unit', 'MiB')
            current.text = str(ram)
    elif action == 'configure-console':
        if set(data) != {'id', 'action'}:
            raise ValueError('Unexpected browser console settings.')
        devices = root.find('devices')
        if devices is None:
            raise ValueError('VM device configuration is missing.')
        if not any(device.get('type') == 'tablet' for device in devices.findall('input')):
            if any(controller.get('model') == 'none' for controller in devices.findall("controller[@type='usb']")):
                raise ValueError('USB is disabled for this VM. Enable a USB controller with a compatible host tool before configuring console input.')
            ET.SubElement(devices, 'input', type='tablet', bus='usb')
        existing = devices.find("graphics[@type='vnc']")
        if existing is not None:
            if existing.find('listen') is None or existing.find('listen').get('type') != 'none':
                raise ValueError('Existing VNC listener needs review in a compatible host tool; it will not be replaced.')
        else:
            graphics = ET.SubElement(devices, 'graphics', type='vnc')
            ET.SubElement(graphics, 'listen', type='none')
    elif action == 'mount':
        if set(data) - {'id', 'action', 'iso'} or data.get('iso', record.get('iso')) != record.get('iso'):
            raise NotImplementedError('Linux currently remounts the retained installer copy; replacement ISO import is not implemented.')
        media = record.get('iso')
        if not isinstance(media, str) or not media.startswith('/'):
            raise ValueError('Installer ownership is missing; restore the VM record.')
        volume = conn.storagePoolLookupByName('default').storageVolLookupByName('virtufold-'+key+'.iso')
        if volume.path() != media:
            raise ValueError('Installer volume identity changed.')
        optical = next((d for d in root.findall('devices/disk')
                        if d.get('device') == 'cdrom' and d.find('target') is not None
                        and d.find('target').get('dev') == 'sda'), None)
        if optical is None or optical.get('type') != 'file' or optical.find('readonly') is None:
            raise ValueError('Expected the owned read-only, file-backed sda optical device.')
        source = optical.find('source')
        if source is not None and source.attrib not in ({}, {'file': media}):
            raise ValueError('Optical media identity changed; refusing to replace unowned media.')
        if source is None:
            source = ET.Element('source')
            optical.insert(1, source)
        source.set('file', media)
    else:
        raise NotImplementedError('Unsupported VM settings action.')
    # Recheck after inspecting dependencies; never start or modify a live guest.
    check_stopped()
    conn.defineXMLFlags(ET.tostring(root, encoding='unicode'), api.VIR_DOMAIN_DEFINE_VALIDATE)
    return {'accepted': True}
