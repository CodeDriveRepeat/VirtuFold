"""Prepared Linux LAN attachments for libvirt networks."""
import json
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET


def candidates(links, physical, version):
    eligible = {}
    for link in links:
        name = link['ifname']
        if 'UP' not in link.get('flags', []) or link.get('link_type') != 'ether':
            continue
        info = link.get('linkinfo', {})
        vid = info.get('info_data', {}).get('id') if info.get('info_kind') == 'vlan' else None
        if name in physical or (vid and link.get('link') in physical):
            eligible[name] = dict(nic=name, mode='macvtap', vlan=vid, tagging=False)
    choices = [row for row in eligible.values()
               if not any(link['ifname'] == row['nic'] and link.get('master') for link in links)]
    for link in links:
        info = link.get('linkinfo', {})
        if info.get('info_kind') != 'bridge' or 'UP' not in link.get('flags', []):
            continue
        uplinks = [eligible[p['ifname']] for p in links if p.get('master') == link['ifname'] and p['ifname'] in eligible]
        if uplinks:
            choices.append(dict(nic=link['ifname'], mode='bridge',
                                vlan=uplinks[0]['vlan'] if len(uplinks) == 1 else None,
                                tagging=version >= 11000000 and info.get('info_data', {}).get('vlan_filtering') == 1))
    return choices


def prepared(conn):
    links = json.loads(subprocess.check_output(['/usr/sbin/ip', '-j', '-d', 'link', 'show'], timeout=5))
    sysnet = Path('/sys/class/net')
    physical = {p.name for p in sysnet.iterdir() if (p/'device').exists() and not (p/'wireless').exists() and not (p/'phy80211').exists()}
    return candidates(links, physical, conn.getLibVersion())


def attach(root, data, choices):
    mode, nic = data['mode'], data.get('nic')
    selected = next((r for r in choices if (r['mode'], r['nic']) == (mode, nic)), None)
    if not selected:
        raise ValueError('Choose an available prepared Linux LAN interface.')
    tag = data.get('vlan')
    if tag is not None and (not selected['tagging'] or type(tag) is not int or not 1 <= tag <= 4094):
        raise ValueError('An access VLAN requires a VLAN-filtering bridge, libvirt 11 or newer, and an ID from 1 to 4094.')
    forward = ET.SubElement(root, 'forward', mode='bridge')
    if mode == 'bridge':
        ET.SubElement(root, 'bridge', name=nic)
    else:
        ET.SubElement(forward, 'interface', dev=nic)
    if tag is not None:
        ET.SubElement(ET.SubElement(root, 'vlan'), 'tag', id=str(tag))
