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
        root=ET.fromstring('<network><name>lab</name><uuid>id</uuid><metadata><managed xmlns="urn:veyra:local:1"/></metadata></network>')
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
        guest.listAllSnapshots.return_value=[]
        guest.XMLDesc.side_effect=['<domain/>','<domain><source file="/pool/base"/></domain>']
        with self.assertRaisesRegex(ValueError,'in use'):
            host.check_storage(conn,['/pool/base'])

if __name__=='__main__':
    unittest.main()
