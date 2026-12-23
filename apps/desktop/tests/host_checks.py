import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch
from xml.etree import ElementTree as ET

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import host

class HostTests(unittest.TestCase):
    def test_marker_alone_does_not_authorize_delete(self):
        root=ET.fromstring('<network><name>lab</name><uuid>id</uuid><metadata><managed xmlns="urn:virtufold:local:1"/></metadata></network>')
        with TemporaryDirectory() as d, patch.object(host,'STATE',Path(d)):
            self.assertFalse(host.network_owned(root,'id'))
            folder=Path(d)/'networks'
            folder.mkdir()
            (folder/'id').write_text('other')
            self.assertFalse(host.network_owned(root,'id'))
            (folder/'id').write_text('lab')
            self.assertTrue(host.network_owned(root,'id'))

    def test_dependency_checks(self):
        conn, pool, volume, guest, snapshot = (Mock() for _ in range(5))
        conn.listAllDomains.return_value=[]
        conn.listAllStoragePools.return_value=[pool]
        pool.name.return_value="default"
        volume.name.return_value="child.qcow2"
        pool.listAllVolumes.return_value=[volume]
        volume.path.return_value='/pool/child'
        volume.XMLDesc.return_value='<volume><backingStore><path>base</path></backingStore></volume>'
        with self.assertRaisesRegex(ValueError,'backs another'):
            host.check_storage(conn,['/pool/base'])
        conn.listAllDomains.return_value=[guest]
        guest.XMLDesc.return_value='<domain/>'
        guest.name.return_value='lab'
        guest.listAllSnapshots.return_value=[snapshot]
        snapshot.getXMLDesc.return_value='<snapshot><source file="/pool/base"/></snapshot>'
        with self.assertRaisesRegex(ValueError,'snapshot'):
            host.check_storage(conn,['/pool/base'])
        guest.UUIDString.return_value='owner'
        conn.listAllStoragePools.return_value=[]
        host.check_storage(conn,['/pool/base'],'owner',True)
        with self.assertRaisesRegex(ValueError,'snapshot'):
            host.check_storage(conn,['/pool/base'],'owner')
        with self.assertRaisesRegex(ValueError,'snapshot'):
            host.check_storage(conn,['/pool/base'],'other',True)
        guest.listAllSnapshots.return_value=[]
        guest.XMLDesc.side_effect=['<domain/>','<domain><source file="/pool/base"/></domain>']
        with self.assertRaisesRegex(ValueError,'in use'):
            host.check_storage(conn,['/pool/base'])

    def test_attach_and_delete_cannot_both_succeed(self):
        import json
        key='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
        name='virtufold-data-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.qcow2'
        for attach_first in (True, False):
            with self.subTest(attach_first=attach_first), TemporaryDirectory() as folder, patch.object(host,'STATE',Path(folder)):
                state=Path(folder)
                (state/'disks').mkdir();(state/'machines').mkdir()
                (state/'disks'/name).write_text('/pool/'+name)
                (state/'machines'/(key+'.json')).write_text(json.dumps(dict(name='owned')))
                conn,pool,vol,vm=(Mock() for _ in range(4))
                conn.storagePoolLookupByName.return_value=pool
                conn.lookupByUUIDString.return_value=vm
                conn.listAllDomains.return_value=[vm]
                conn.listAllStoragePools.return_value=[]
                vm.name.return_value='owned';vm.UUIDString.return_value=key
                vm.isActive.return_value=False;vm.listAllSnapshots.return_value=[]
                vol.path.return_value='/pool/'+name
                disks=[];exists=[True]
                def lookup(value):
                    if not exists[0]:raise ValueError('Volume was removed')
                    return vol
                pool.storageVolLookupByName.side_effect=lookup
                vm.XMLDesc.side_effect=lambda flags:'<domain><devices>'+''.join(disks)+'</devices></domain>'
                vm.attachDeviceFlags.side_effect=lambda xml,flags:disks.append(xml)
                vol.delete.side_effect=lambda flags:exists.__setitem__(0,False)
                actions=['attach','remove-disk'] if attach_first else ['remove-disk','attach']
                host.data_disk(conn,actions[0],dict(id=key,name=name))
                with self.assertRaises(ValueError):
                    host.data_disk(conn,actions[1],dict(id=key,name=name))
                self.assertEqual(bool(disks),attach_first)
                self.assertEqual(exists[0],attach_first)

if __name__=='__main__':
    unittest.main()
