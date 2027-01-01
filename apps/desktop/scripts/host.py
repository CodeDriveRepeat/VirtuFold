"""Local libvirt inventory and managed network/storage operations."""
import ipaddress
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import uuid
import xml.etree.ElementTree as ET

import libvirt
import lan_attachments
import network_groups
import vm_settings

CAPABILITIES = json.loads(Path(__file__).with_name('capabilities.json').read_text())['libvirt']

MARK = "{urn:virtufold:local:1}managed"
PRIVATE = [ipaddress.ip_network(x) for x in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')]


def subnet(value):
    net = ipaddress.IPv4Network(value)
    if not 16 <= net.prefixlen <= 28 or not any(net.subnet_of(p) for p in PRIVATE):
        raise ValueError('Choose a private IPv4 subnet between /16 and /28.')
    return net


def uplinks():
    routes = json.loads(subprocess.check_output(['/usr/sbin/ip', '-j', '-4', 'route']))
    return [r['dev'] for r in routes if r['dst'] == 'default' and 'dev' in r], routes


def network_owned(root, key):
    record = STATE/'networks'/key
    return (root.find('metadata/'+MARK) is not None and record.is_file()
            and record.read_text() == root.findtext('name') and root.findtext('uuid') == key)


def describe(network):
    root = ET.fromstring(network.XMLDesc(0))
    forward = root.find('forward')
    ranges = []
    for ip in root.findall('ip'):
        if ip.get('family') == 'ipv6':
            continue
        block = ipaddress.IPv4Network(ip.get('address')+'/'+ip.get('prefix',ip.get('netmask','24')), strict=False)
        ranges.append(dict(cidr=str(block),gateway=ip.get('address'),dhcp=', '.join(
            r.get('start')+' – '+r.get('end') for r in ip.findall('dhcp/range'))))
    mode = forward.get('mode', 'nat') if forward is not None else 'internal'
    nic = forward.get('dev', '') if forward is not None else ''
    if mode == 'bridge':
        if root.find('bridge') is not None:
            nic = root.find('bridge').get('name', '')
        elif forward.find('interface') is not None:
            mode, nic = 'macvtap', forward.find('interface').get('dev', '')
    tags = [tag.get('id') for tag in root.findall('vlan/tag') if tag.get('id')]
    return dict(name=network.name(), id=network.UUIDString(), active=bool(network.isActive()),
                mode=mode,
                nic=nic, vlanTags=tags, ranges=ranges,
                managed=network_owned(root,network.UUIDString()))


def create_network(conn, data):
    name, mode = data['name'], data['mode']
    if not re.fullmatch('[A-Za-z][A-Za-z0-9_-]{0,50}', name) or mode not in ('internal','nat','bridge','macvtap'):
        raise ValueError('Invalid name or network mode.')
    if data.get('vlan') is not None and mode != 'bridge':
        raise ValueError('Assign an access VLAN on a prepared VLAN-filtering bridge.')
    root = ET.Element('network')
    ET.SubElement(root,'name').text = name
    ET.SubElement(root,'uuid').text = str(uuid.uuid4())
    ET.SubElement(ET.SubElement(root,'metadata'),MARK)
    if mode in ('bridge', 'macvtap'):
        if data.get('cidr'):
            raise ValueError('Prepared LAN attachments use external addressing.')
        lan_attachments.attach(root, data, lan_attachments.prepared(conn))
        if any(n.name() == name for n in conn.listAllNetworks()):
            raise ValueError('Network name already in use.')
    else:
        block = subnet(data['cidr'])
        devices, routes = uplinks()
        nic = data.get('nic')
        if nic and (mode != 'nat' or nic not in devices):
            raise ValueError('Choose a current outbound interface.')
        for net in conn.listAllNetworks():
            if net.name() == name or any(block.overlaps(ipaddress.ip_network(r['cidr'])) for r in describe(net)['ranges']):
                raise ValueError('Network name or address range already in use.')
        for route in routes:
            if route['dst'] != 'default' and block.overlaps(ipaddress.ip_network(route['dst'])):
                raise ValueError('Subnet overlaps an existing host route.')
        if mode == 'nat':
            ET.SubElement(root,'forward',mode='nat',**({'dev':nic} if nic else {}))
        else:
            ET.SubElement(root,'dns',enable='no')
        ip = ET.SubElement(root,'ip',address=str(block[1]),netmask=str(block.netmask))
        ET.SubElement(ET.SubElement(ip,'dhcp'),'range',start=str(block[2]),end=str(block[-2]))
    records = STATE/'networks'
    records.mkdir(mode=0o700,parents=True,exist_ok=True)
    net = conn.networkDefineXML(ET.tostring(root,encoding='unicode'))
    try:
        net.create()
        net.setAutostart(1)
        (records/net.UUIDString()).write_text(name)
    except Exception:
        if net.isActive():
            net.destroy()
        net.undefine()
        raise
    return describe(net)


def definitions(domain):
    yield ET.fromstring(domain.XMLDesc(0))
    if domain.isActive() and domain.isPersistent():
        yield ET.fromstring(domain.XMLDesc(libvirt.VIR_DOMAIN_XML_INACTIVE))


def inventory(conn):
    machines, disks = [], []
    for domain in conn.listAllDomains():
        xml = next(definitions(domain))
        networks = [n.get('network',n.get('bridge',n.get('dev','—'))) for n in xml.findall('devices/interface/source')]
        info = domain.info()
        machines.append(dict(id=domain.UUIDString(),name=domain.name(),managed=(STATE/'machines'/(domain.UUIDString()+'.json')).is_file(),cpu=info[3],ram=info[1]//1024,
            state=['unknown','running','blocked','paused','shutting down','shut off','crashed','suspended'][info[0]], networks=networks))
        for d in xml.findall('devices/disk'):
            source = d.find('source')
            if source is not None:
                disks.append(dict(vm=domain.name(),target=d.find('target').get('dev'),kind=d.get('device'),
                                  file=source.get('file') or source.get('dev') or source.get('volume') or source.get('name','—')))
    pool_error = None
    try:
        pool = conn.storagePoolLookupByName('default')
    except libvirt.libvirtError as error:
        if error.get_error_code() != libvirt.VIR_ERR_NO_STORAGE_POOL:
            raise
        pool = None
        pool_error = 'Create and activate a directory storage pool named default in your libvirt host tools before creating a VM. Existing VMs remain available.'
    volumes = []
    if pool is not None and pool.isActive():
        for vol in pool.listAllVolumes():
            if vol.name().lower().endswith(('.iso','.qcow2','.img','.raw')):
                volumes.append(dict(name=vol.name(),file=vol.path(),size=vol.info()[1],managed=(STATE/'disks'/vol.name()).is_file()))
    networks = [describe(n) for n in conn.listAllNetworks()]
    groups = network_groups.inventory(STATE, networks)
    return dict(**groups,capabilities={**CAPABILITIES, **({'description': CAPABILITIES['description']+' '+pool_error} if pool_error else {})},machines=sorted(machines,key=lambda v:v['name']),disks=disks,volumes=volumes,
                networks=networks,nics=uplinks()[0],lanAttachments=lan_attachments.prepared(conn))


STATE = Path(os.getenv('XDG_STATE_HOME') or Path.home()/'.local/state')/'virtufold'


def check_storage(conn, paths, owner=None, allow_owner_snapshots=False):
    targets = {os.path.realpath(p) for p in paths}
    names = {os.path.basename(p) for p in targets}
    for vm in conn.listAllDomains():
        for definition in definitions(vm):
            if vm.UUIDString() != owner:
                for source in definition.iter('source'):
                    if source.get('volume') in names or (source.get('file') and os.path.realpath(source.get('file')) in targets):
                        raise ValueError('Disk in use by '+vm.name())
        for snapshot in ([] if allow_owner_snapshots and vm.UUIDString() == owner else vm.listAllSnapshots()):
            if any(n in snapshot.getXMLDesc() for n in names):
                raise ValueError('Storage referenced by snapshot of '+vm.name())
    for pool in conn.listAllStoragePools(libvirt.VIR_CONNECT_LIST_STORAGE_POOLS_ACTIVE):
        for volume in pool.listAllVolumes():
            try:
                description = volume.XMLDesc(0)
            except libvirt.libvirtError as error:
                if error.get_error_code() == libvirt.VIR_ERR_NO_STORAGE_VOL:
                    continue  # A cached pool entry disappeared during enumeration.
                raise
            backing = ET.fromstring(description).findtext('backingStore/path')
            if backing and os.path.realpath(os.path.join(os.path.dirname(volume.path()),backing)) in targets:
                raise ValueError('Storage backs another volume in '+pool.name())


def data_disk(conn, action, data):
    pool = conn.storagePoolLookupByName('default')
    records = STATE/'disks'
    records.mkdir(mode=0o700, parents=True, exist_ok=True)
    if action == 'disk':
        size = data['size']
        if not isinstance(size, int) or not 1 <= size <= 512:
            raise ValueError('Disk size must be 1 to 512 GiB.')
        name = 'virtufold-data-'+str(uuid.uuid4())+'.qcow2'
        vol = pool.createXML(f'<volume><name>{name}</name><capacity unit="GiB">{size}</capacity>'
                             '<allocation>0</allocation><target><format type="qcow2"/></target></volume>',0)
        try:
            (records/name).write_text(vol.path())
        except Exception:
            vol.delete(0)
            raise
        return name
    name = data['name']
    if not re.fullmatch(r'virtufold-data-[0-9a-f-]{36}\.qcow2',name):
        raise ValueError('Select a managed data disk.')
    vol = pool.storageVolLookupByName(name)
    if (records/name).read_text() != vol.path():
        raise ValueError('Disk identity changed.')
    if action == 'detach' or action == 'attach':
        key = str(uuid.UUID(data['id']))
        domain = conn.lookupByUUIDString(key)
        record = json.loads((STATE/'machines'/(key+'.json')).read_text())
        if domain.name() != record['name'] or domain.isActive():
            raise ValueError('Select a stopped VirtuFold VM.')
        disks = next(definitions(domain)).findall('devices/disk')
        if action == 'detach':
            for disk in disks:
                if disk.find('source') is not None and disk.find('source').get('file') == vol.path():
                    domain.detachDeviceFlags(ET.tostring(disk,encoding='unicode'),libvirt.VIR_DOMAIN_AFFECT_CONFIG)
                    return True
            raise ValueError('Disk is not attached.')
    check_storage(conn,[vol.path()])
    if action == 'remove-disk':
        vol.delete(0)
        (records/name).unlink()
        return True
    used = {d.find('target').get('dev') for d in disks}
    target = next(('vd'+c for c in 'bcdefghijklmnopqrstuvwxyz' if 'vd'+c not in used),None)
    if not target:
        raise ValueError('No free VirtIO disk slot.')
    disk = ET.Element('disk',type='file',device='disk')
    ET.SubElement(disk,'driver',name='qemu',type='qcow2')
    ET.SubElement(disk,'source',file=vol.path())
    ET.SubElement(disk,'target',dev=target,bus='virtio')
    domain.attachDeviceFlags(ET.tostring(disk,encoding='unicode'),libvirt.VIR_DOMAIN_AFFECT_CONFIG)
    return True


def assert_detached(conn,net):
    for vm in conn.listAllDomains():
        for xml in definitions(vm):
            if any(n.get('network') == net.name() for n in xml.findall('devices/interface/source')):
                raise ValueError('Network in use by '+vm.name())
    if net.isActive():
        if net.listAllPorts():
            raise ValueError('Network still has connected devices.')

def update_vlan(conn,data):
    net = conn.networkLookupByUUIDString(str(uuid.UUID(data['id'])))
    row = describe(net)
    if not row['managed'] or row['mode'] != 'bridge' or row['vlanTags'] != [str(data.get('previousVlan'))]:
        raise ValueError('Refresh and choose an owned single-tag access network.')
    verified = ET.Element('network')
    lan_attachments.attach(verified, dict(mode='bridge',nic=row['nic'],vlan=data['vlan']), lan_attachments.prepared(conn))
    if verified.find('vlan/tag') is None:
        raise ValueError('Choose an access VLAN ID.')
    assert_detached(conn,net)
    active = net.isActive()
    original = net.XMLDesc(libvirt.VIR_NETWORK_XML_INACTIVE if active else 0)
    xml = ET.fromstring(original)
    if (xml.findtext('uuid') != row['id'] or xml.find('metadata/'+MARK) is None or
            [tag.get('id') for tag in xml.findall('vlan/tag')] != row['vlanTags'] or
            xml.find('bridge') is None or xml.find('bridge').get('name') != row['nic']):
        raise ValueError('Persistent network configuration changed. Refresh before editing.')
    if xml.find('vlan').get('trunk') == 'yes':
        raise ValueError('Trunk networks require a separate workflow.')
    xml.find('vlan/tag').set('id', str(data['vlan']))
    if active:
        net.destroy()
    try:
        changed = conn.networkDefineXML(ET.tostring(xml, encoding='unicode'))
        if active:
            changed.create()
    except Exception:
        restored = conn.networkDefineXML(original)
        if active:
            restored.create()
        raise
    return describe(changed)


def remove_network(conn,key):
    net = conn.networkLookupByUUIDString(key)
    if not describe(net)['managed']:
        raise ValueError('Only VirtuFold networks can be removed.')
    assert_detached(conn,net)
    if net.isActive():
        net.destroy()
    net.undefine()
    (STATE/'networks'/key).unlink()
    return True


def execute(conn,action,data):
    if action == 'vm-settings':
        return vm_settings.apply(conn, STATE, data, libvirt)
    if action != 'storage-check' and action not in CAPABILITIES['operations']['host']:
        raise NotImplementedError('Unsupported host action')
    if action in ('vnet','update-vnet','remove-vnet','subnet','update-subnet','remove-subnet'):
        return network_groups.execute(conn,STATE,action,data,create_network,remove_network,describe)
    if action in ('disk','attach','detach','remove-disk'):
        return data_disk(conn,action,data)
    if action == 'storage-check':
        check_storage(conn,data['paths'],data.get('owner'),data.get('allowOwnerSnapshots', False))
        return True
    if action == 'inventory':
        return inventory(conn)
    if action == 'update-vlan':
        return update_vlan(conn,data)
    if action == 'network':
        return create_network(conn,data)
    if action == 'remove-network':
        key = str(uuid.UUID(data['id']))
        if any(row['networkId']==key for row in network_groups.load(STATE,'subnets')):
            raise ValueError('Remove the grouped subnet through Subnets.')
        return remove_network(conn,key)
    raise ValueError('Unsupported host action')


if __name__ == '__main__':
    try:
        conn = libvirt.open('qemu:///system')
        print(json.dumps(execute(conn,sys.argv[1],json.loads(sys.argv[2]))))
    except Exception as error:
        outcome = 'unsupported' if isinstance(error, NotImplementedError) else 'conflict' if isinstance(error, ValueError) else 'denied' if isinstance(error, PermissionError) else 'failed'
        sys.exit(json.dumps(dict(outcome=outcome,error=str(error))))
