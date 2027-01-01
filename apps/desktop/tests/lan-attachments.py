"""Exercise the normal libvirt lifecycle using its in-memory test driver."""
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
import host
import lan_attachments
import libvirt


class PreparedNetworks(unittest.TestCase):
    def test_inventory_and_lifecycle(self):
        links = [
            dict(ifname='eth0', link_type='ether', flags=['UP'], master='br0'),
            dict(ifname='eth1', link_type='ether', flags=['UP']),
            dict(ifname='eth1.42', link='eth1', link_type='ether', flags=['UP'],
                 linkinfo=dict(info_kind='vlan', info_data=dict(id=42))),
            dict(ifname='br0', flags=['UP'], linkinfo=dict(info_kind='bridge', info_data=dict(vlan_filtering=1))),
            dict(ifname='wifi', flags=['UP'], link_type='ether')]
        choices = lan_attachments.candidates(links, {'eth0','eth1'}, 11000000)
        self.assertEqual({r['nic'] for r in choices}, {'eth1','eth1.42','br0'})
        self.assertEqual(next(r['vlan'] for r in choices if r['nic']=='eth1.42'), 42)
        conn = libvirt.open('test:///default')
        self.addCleanup(conn.close)
        with tempfile.TemporaryDirectory() as tmp, patch.object(host,'STATE',pathlib.Path(tmp)), patch.object(lan_attachments,'prepared',return_value=choices):
            for mode, nic, vlan in [('bridge','br0',42),('macvtap','eth1.42',None)]:
                data=dict(name='lab-'+mode,mode=mode,nic=nic,vlan=vlan)
                row=host.create_network(conn,data)
                self.assertTrue(row['managed'] and row['active'])
                self.assertEqual((row['mode'],row['nic'],row['vlanTags']),(mode,nic,[str(vlan)] if vlan else []))
                xml=ET.fromstring(conn.networkLookupByUUIDString(row['id']).XMLDesc(0))
                self.assertIsNone(xml.find('ip'))
                conn.networkLookupByUUIDString(row['id']).destroy()  # Test driver cannot enumerate live ports.
                if vlan:
                    updated=host.update_vlan(conn,dict(id=row['id'],previousVlan=vlan,vlan=43))
                    self.assertEqual(updated['vlanTags'], ['43'])
                    with self.assertRaises(ValueError):
                        host.update_vlan(conn,dict(id=row['id'],previousVlan=vlan,vlan=44))
                self.assertTrue(host.remove_network(conn,row['id']))
            for mode,nic,tag in [('bridge','br0',0),('bridge','br0',4095),('macvtap','eth1',42),('bridge','unknown',None)]:
                with self.assertRaises(ValueError):
                    host.create_network(conn,dict(name='bad',mode=mode,nic=nic,vlan=tag))
            older=lan_attachments.candidates(links,{'eth0','eth1'},10000000)
            with self.assertRaises(ValueError):
                lan_attachments.attach(ET.Element('network'),dict(mode='bridge',nic='br0',vlan=42),older)

if __name__=='__main__':
    unittest.main()
