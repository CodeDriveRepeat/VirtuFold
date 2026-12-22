import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import sys
import unittest
from unittest.mock import Mock
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import vm_settings

KEY = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
API = SimpleNamespace(VIR_DOMAIN_SHUTOFF=5, VIR_DOMAIN_XML_INACTIVE=2,
                      VIR_DOMAIN_XML_SECURE=1, VIR_DOMAIN_DEFINE_VALIDATE=1)
XML = f'''<domain type="kvm"><name>owned</name><uuid>{KEY}</uuid>
<metadata><note xmlns="urn:example">keep</note></metadata>
<memory unit="KiB">2097152</memory><currentMemory unit="KiB">2097152</currentMemory>
<vcpu>2</vcpu><cpu mode="host-passthrough"/>
<devices><disk type="file" device="disk"><source file="/pool/data.qcow2"/></disk>
<disk type="file" device="cdrom"><driver name="qemu" type="raw"/><target dev="sda" bus="sata"/><readonly/></disk>
<interface type="network"><source network="lab"/><mac address="52:54:00:00:00:01"/></interface>
<graphics type="spice" passwd="private-fixture"/></devices></domain>'''


class SettingsTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = Path(temp.name)
        (self.state/'machines').mkdir()
        self.record = dict(id=KEY, name='owned', phase='ready', iso='/pool/installer.iso')
        self.write_record()
        self.conn, self.vm = Mock(), Mock()
        self.conn.lookupByUUIDString.return_value = self.vm
        self.vm.UUIDString.return_value = KEY
        self.vm.name.return_value = 'owned'
        self.vm.isPersistent.return_value = True
        self.vm.isActive.return_value = False
        self.vm.state.return_value = (5, 0)
        self.vm.XMLDesc.return_value = XML
        self.conn.storagePoolLookupByName.return_value.storageVolLookupByName.return_value.path.return_value = self.record['iso']

    def write_record(self):
        (self.state/'machines'/(KEY+'.json')).write_text(json.dumps(self.record))

    def apply(self, action='configure', **values):
        return vm_settings.apply(self.conn, self.state, dict(id=KEY, action=action, **values), API)

    def defined(self):
        xml, flags = self.conn.defineXMLFlags.call_args.args
        self.assertEqual(flags, API.VIR_DOMAIN_DEFINE_VALIDATE)
        return ET.fromstring(xml)

    def test_cpu_memory_edit_preserves_identity_devices_metadata_and_private_fields(self):
        self.assertEqual(self.apply(cpu=4, ram=4096), {'accepted': True})
        root = self.defined()
        self.assertEqual(root.findtext('uuid'), KEY)
        self.assertEqual(root.findtext('vcpu'), '4')
        self.assertEqual(root.findtext('memory'), '4096')
        self.assertEqual(root.find('memory').get('unit'), 'MiB')
        self.assertEqual(root.findtext('currentMemory'), '4096')
        original = ET.fromstring(XML)
        for name in ('devices', 'metadata', 'cpu'):
            self.assertEqual(ET.tostring(root.find(name)), ET.tostring(original.find(name)))
        self.vm.XMLDesc.assert_called_once_with(API.VIR_DOMAIN_XML_INACTIVE | API.VIR_DOMAIN_XML_SECURE)

    def test_range_checks_unsupported_fields_and_custom_tuning_preserve_definition(self):
        for cpu, ram in [(0, 2048), (17, 2048), (True, 2048), (2, 511), (2, 32769), (2, 1.5)]:
            with self.subTest(cpu=cpu, ram=ram), self.assertRaises(ValueError):
                self.apply(cpu=cpu, ram=ram)
        with self.assertRaises(NotImplementedError):
            self.apply(cpu=2, ram=2048, hardware={})
        self.vm.XMLDesc.return_value = XML.replace('<cpu mode="host-passthrough"/>', '<cpu><topology sockets="1" cores="2" threads="1"/></cpu>')
        with self.assertRaisesRegex(NotImplementedError, 'topology'):
            self.apply(cpu=4, ram=2048)
        self.conn.defineXMLFlags.assert_not_called()

    def test_running_unknown_and_changed_identity_are_rejected(self):
        for state in (1, 3, 6, 7):
            self.vm.state.return_value = (state, 0)
            with self.subTest(state=state), self.assertRaisesRegex(ValueError, 'Shut down'):
                self.apply(cpu=2, ram=2048)
        self.vm.state.return_value = (5, 0)
        self.vm.name.return_value = 'foreign'
        with self.assertRaisesRegex(ValueError, 'identity'):
            self.apply(cpu=2, ram=2048)
        self.vm.name.return_value = 'owned'
        self.vm.XMLDesc.return_value = XML.replace(KEY, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
        with self.assertRaisesRegex(ValueError, 'identity'):
            self.apply(cpu=2, ram=2048)
        self.conn.defineXMLFlags.assert_not_called()

    def test_memory_tuning_and_maximum_are_not_silently_overridden(self):
        self.vm.XMLDesc.return_value = XML.replace('<devices>', '<memtune><hard_limit unit="MiB">2048</hard_limit></memtune><devices>')
        with self.assertRaisesRegex(NotImplementedError, 'memory tuning'):
            self.apply(cpu=2, ram=4096)
        self.vm.XMLDesc.return_value = XML.replace('<vcpu>', '<maxMemory unit="MiB">2048</maxMemory><vcpu>')
        with self.assertRaisesRegex(ValueError, 'maximum memory'):
            self.apply(cpu=2, ram=4096)
        self.conn.defineXMLFlags.assert_not_called()

    def test_incomplete_record_or_missing_ownership_never_changes_host(self):
        self.record['phase'] = 'removing'
        self.write_record()
        with self.assertRaisesRegex(ValueError, 'recovery'):
            self.apply(cpu=2, ram=2048)
        self.conn.lookupByUUIDString.assert_not_called()
        (self.state/'machines'/(KEY+'.json')).unlink()
        with self.assertRaises(FileNotFoundError):
            self.apply(cpu=2, ram=2048)

    def test_remount_checks_owned_volume_and_keeps_all_other_devices(self):
        self.apply('mount')
        root = self.defined()
        disk = root.find("devices/disk[@device='cdrom']")
        self.assertEqual(disk.find('source').get('file'), self.record['iso'])
        self.assertIsNotNone(disk.find('readonly'))
        disk.remove(disk.find('source'))
        self.assertEqual(ET.tostring(root), ET.tostring(ET.fromstring(XML)))
        self.conn.storagePoolLookupByName.return_value.storageVolLookupByName.assert_called_once_with('virtufold-'+KEY+'.iso')

    def test_remount_refuses_replacement_missing_volume_and_foreign_attachment(self):
        with self.assertRaises(NotImplementedError):
            self.apply('mount', iso='/user/replacement.iso')
        volume = self.conn.storagePoolLookupByName.return_value.storageVolLookupByName.return_value
        volume.path.return_value = '/pool/foreign.iso'
        with self.assertRaisesRegex(ValueError, 'volume identity'):
            self.apply('mount')
        volume.path.return_value = self.record['iso']
        self.vm.XMLDesc.return_value = XML.replace('<target dev="sda"', '<source file="/foreign.iso"/><target dev="sda"')
        with self.assertRaisesRegex(ValueError, 'unowned media'):
            self.apply('mount')
        self.vm.XMLDesc.return_value = XML.replace('<readonly/>', '')
        with self.assertRaisesRegex(ValueError, 'read-only'):
            self.apply('mount')
        self.conn.defineXMLFlags.assert_not_called()

    def test_rechecks_power_state_before_definition_and_propagates_failure(self):
        self.vm.state.side_effect = [(5, 0), (1, 0)]
        with self.assertRaisesRegex(ValueError, 'Shut down'):
            self.apply(cpu=4, ram=4096)
        self.conn.defineXMLFlags.assert_not_called()
        self.vm.state.side_effect = None
        self.conn.defineXMLFlags.side_effect = RuntimeError('definition rejected')
        with self.assertRaisesRegex(RuntimeError, 'definition rejected'):
            self.apply(cpu=4, ram=4096)
        self.assertEqual(json.loads((self.state/'machines'/(KEY+'.json')).read_text()), self.record)


    def test_browser_console_adds_private_vnc_without_replacing_existing_graphics(self):
        self.vm.XMLDesc.return_value = XML.replace('</devices>', '<graphics type="spice" port="5900"/></devices>')
        self.apply('configure-console')
        root = self.defined()
        self.assertTrue(any(g.get("port") == "5900" for g in root.findall("devices/graphics[@type='spice']")))
        self.assertEqual(root.find("devices/graphics[@type='vnc']/listen").get('type'), 'none')
        self.assertEqual(root.find("devices/input[@type='tablet']").get('bus'), 'usb')
        self.vm.XMLDesc.return_value = XML.replace('</devices>', '<graphics type="vnc" port="5901"/></devices>')
        self.conn.defineXMLFlags.reset_mock()
        with self.assertRaisesRegex(ValueError, 'Existing VNC listener'):
            self.apply('configure-console')
        self.conn.defineXMLFlags.assert_not_called()

    def test_console_input_keeps_existing_tablet_and_rejects_disabled_usb_or_running_guest(self):
        self.vm.XMLDesc.return_value = XML.replace('</devices>', '<input type="tablet" bus="virtio"/></devices>')
        self.apply('configure-console')
        self.assertEqual(len(self.defined().findall("devices/input[@type='tablet']")), 1)
        self.assertEqual(self.defined().find("devices/input[@type='tablet']").get('bus'), 'virtio')
        self.conn.defineXMLFlags.reset_mock()
        self.vm.XMLDesc.return_value = XML.replace('</devices>', '<controller type="usb" model="none"/></devices>')
        with self.assertRaisesRegex(ValueError, 'USB is disabled'):
            self.apply('configure-console')
        self.conn.defineXMLFlags.assert_not_called()
        self.vm.isActive.return_value = True
        with self.assertRaisesRegex(ValueError, 'Shut down'):
            self.apply('configure-console')
        self.conn.defineXMLFlags.assert_not_called()

if __name__ == '__main__':
    unittest.main()
