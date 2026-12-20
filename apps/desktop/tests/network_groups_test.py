import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import network_groups as g
import tempfile
import unittest
import uuid

class Groups(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.state=Path(self.temp.name);self.networks={};self.attached=False
        outer=self
        class Conn:
            def networkLookupByUUIDString(self,key):
                row=outer.networks[key]
                class Net:
                    def name(self):return row['name']
                    def UUIDString(self):return row['id']
                return Net()
            def listAllNetworks(self):
                return [self.networkLookupByUUIDString(key) for key in outer.networks]
        self.conn=Conn()
    def create(self,conn,data):
        key=str(uuid.uuid4());row=dict(id=key,name=data['name'],mode=data['mode'],nic='',managed=True,active=True,ranges=[]);self.networks[key]=row;return row
    def remove(self,conn,key):
        if self.attached:raise ValueError('Network in use')
        del self.networks[key]
    def run_action(self,action,data):
        return g.execute(self.conn,self.state,action,data,self.create,self.remove,lambda net:dict(managed=True))
    def test_independent_subnets_and_empty_groups(self):
        v=self.run_action('vnet',dict(name='lab',cidr='10.50.0.0/16'));self.assertEqual(self.networks,{})
        s=[]
        for i in [1,2]:s.append(self.run_action('subnet',dict(vnetId=v['id'],name='sub'+str(i),cidr=f'10.50.{i}.0/24',mode='internal')))
        self.assertNotEqual(s[0]['networkId'],s[1]['networkId'])
        networks=list(self.networks.values());inv=g.inventory(self.state,networks)
        self.assertEqual(len(inv['vnets']),1);self.assertEqual(len(inv['subnets']),2);self.assertEqual(networks[0]['vnetId'],v['id'])
        with self.assertRaisesRegex(ValueError,'subnets first'):self.run_action('remove-vnet',dict(id=v['id']))
        self.attached=True
        with self.assertRaisesRegex(ValueError,'in use'):self.run_action('remove-subnet',dict(id=s[0]['id']))
        self.assertEqual(len(g.load(self.state,'subnets')),2)
        self.attached=False
        for row in s:self.run_action('remove-subnet',dict(id=row['id']))
        self.run_action('remove-vnet',dict(id=v['id']));self.assertEqual(self.networks,{})
    def test_bounds_overlap_updates_and_ownership(self):
        v=self.run_action('vnet',dict(name='lab',cidr='10.50.0.0/16'))
        with self.assertRaises(ValueError):self.run_action('vnet',dict(name='overlap',cidr='10.50.1.0/24'))
        with self.assertRaises(ValueError):self.run_action('subnet',dict(vnetId=v['id'],name='outside',cidr='10.51.0.0/24',mode='nat'))
        s=self.run_action('subnet',dict(vnetId=v['id'],name='one',cidr='10.50.1.0/24',mode='nat'))
        with self.assertRaises(ValueError):self.run_action('subnet',dict(vnetId=v['id'],name='two',cidr=s['cidr'],mode='nat'))
        with self.assertRaises(ValueError):self.run_action('update-vnet',dict(id=v['id'],name='lab',cidr='10.51.0.0/16'))
        self.assertEqual(self.run_action('update-subnet',dict(id=s['id'],name='renamed'))['name'],'renamed')
        with self.assertRaises(ValueError):self.run_action('update-subnet',dict(id=s['id'],name='renamed',cidr='10.50.2.0/24'))
        with self.assertRaises(ValueError):self.run_action('remove-vnet',dict(id=str(uuid.uuid4())))
        import json
        file=self.state/'vnets'/(v['id']+'.json');row=json.loads(file.read_text());row['uid']=-1;file.write_text(json.dumps(row))
        with self.assertRaisesRegex(ValueError,'ownership'):g.load(self.state,'vnets')

    def test_interrupted_removal_resumes_without_removing_another_network(self):
        v=self.run_action('vnet',dict(name='lab',cidr='10.50.0.0/16'))
        s=self.run_action('subnet',dict(vnetId=v['id'],name='one',cidr='10.50.1.0/24',mode='internal'))
        other=self.run_action('subnet',dict(vnetId=v['id'],name='two',cidr='10.50.2.0/24',mode='internal'))
        original=self.remove
        def interrupted(conn,key):
            original(conn,key)
            raise OSError('Interrupted after undefine')
        self.remove=interrupted
        with self.assertRaisesRegex(OSError,'Interrupted'):
            self.run_action('remove-subnet',dict(id=s['id']))
        self.assertTrue(next(r for r in g.load(self.state,'subnets') if r['id']==s['id'])['deleting'])
        records=self.state/'networks';records.mkdir()
        (records/s['networkId']).write_text(s['networkName'])
        self.remove=original
        self.run_action('remove-subnet',dict(id=s['id']))
        self.assertEqual([r['id'] for r in g.load(self.state,'subnets')],[other['id']])
        self.assertEqual(list(self.networks),[other['networkId']])
        self.assertFalse((records/s['networkId']).exists())

    def test_missing_network_requires_recorded_removal_intent(self):
        v=self.run_action('vnet',dict(name='lab',cidr='10.50.0.0/16'))
        s=self.run_action('subnet',dict(vnetId=v['id'],name='one',cidr='10.50.1.0/24',mode='internal'))
        del self.networks[s['networkId']]
        with self.assertRaisesRegex(ValueError,'missing'):
            self.run_action('remove-subnet',dict(id=s['id']))
        self.assertEqual(len(g.load(self.state,'subnets')),1)

if __name__=='__main__':unittest.main()
