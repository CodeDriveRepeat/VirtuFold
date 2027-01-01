"""User-owned logical VNets; each subnet has a separate libvirt L2 network."""
import ipaddress
import json
import os
import re
import uuid


def name(value):
    if not isinstance(value, str) or not re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]{0,50}', value):
        raise ValueError('Use a name starting with a letter, then letters, digits, underscore or hyphen.')
    return value


def block(value):
    net = ipaddress.IPv4Network(value)
    private = [ipaddress.ip_network(c) for c in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')]
    if not 8 <= net.prefixlen <= 28 or not any(net.subnet_of(p) for p in private):
        raise ValueError('VNet must be a private IPv4 range between /8 and /28.')
    return net


def load(state, kind):
    directory = state/kind
    if not directory.exists():
        return []
    result = []
    for file in directory.glob('*.json'):
        row = json.loads(file.read_text())
        if str(uuid.UUID(row['id'])) != file.stem or row.get('uid') != os.getuid():
            raise ValueError('Network registry ownership mismatch.')
        result.append(row)
    return result


def save(state, kind, row):
    directory = state/kind
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    row = dict(row,uid=os.getuid())
    target = directory/(row['id']+'.json')
    temp = target.with_suffix('.tmp')
    fd = os.open(temp,os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o600)
    with os.fdopen(fd,'w') as stream:
        json.dump(row,stream)
    temp.replace(target)


def inventory(state, networks):
    vnets, subnets = load(state,'vnets'), load(state,'subnets')
    by_id = {n['id']:n for n in networks}
    result = []
    for row in subnets:
        actual = by_id.get(row['networkId'])
        matched = actual and actual['managed'] and actual['name'] == row['networkName']
        result.append(dict(row, active=bool(matched and actual['active']), managed=bool(matched),
                           ranges=actual['ranges'] if matched else []))
        if matched:
            actual.update(vnetId=row['vnetId'],subnetId=row['id'])
    return dict(vnets=vnets,subnets=result)


def execute(conn, state, action, data, create_network, remove_network, describe):
    vnets, subnets = load(state,'vnets'), load(state,'subnets')
    if action in ('vnet','update-vnet'):
        key = str(uuid.uuid4()) if action == 'vnet' else str(uuid.UUID(data['id']))
        if action == 'update-vnet' and not any(v['id']==key for v in vnets):
            raise ValueError('VNet is not owned by this user.')
        label, cidr = name(data['name']), block(data['cidr'])
        if any(v['id'] != key and (v['name']==label or cidr.overlaps(block(v['cidr']))) for v in vnets):
            raise ValueError('VNet name or address range overlaps another VNet.')
        if any(s['vnetId']==key and not ipaddress.ip_network(s['cidr']).subnet_of(cidr) for s in subnets):
            raise ValueError('VNet must contain its existing subnets.')
        row = dict(id=key,name=label,cidr=str(cidr))
        save(state,'vnets',row)
        return row
    if action == 'remove-vnet':
        key = str(uuid.UUID(data['id']))
        if not any(v['id']==key for v in vnets):
            raise ValueError('VNet is not owned by this user.')
        if any(s['vnetId']==key for s in subnets):
            raise ValueError('Remove the VNet subnets first.')
        (state/'vnets'/(key+'.json')).unlink()
        return True
    if action == 'subnet':
        if data.get('mode') not in ('internal','nat'):
            raise ValueError('Choose an internal or NAT mode for a managed subnet.')
        parent = next((v for v in vnets if v['id']==data['vnetId']),None)
        if parent is None:
            raise ValueError('Choose an owned VNet.')
        label, cidr = name(data['name']), ipaddress.IPv4Network(data['cidr'])
        if not 16 <= cidr.prefixlen <= 28 or not cidr.subnet_of(block(parent['cidr'])):
            raise ValueError('Subnet must be /16 to /28 and contained in its VNet.')
        if any(s['vnetId']==parent['id'] and s['name']==label for s in subnets):
            raise ValueError('Subnet name already exists in this VNet.')
        if any(cidr.overlaps(ipaddress.ip_network(s['cidr'])) for s in subnets):
            raise ValueError('Subnet overlaps another subnet.')
        key = str(uuid.uuid4())
        net = create_network(conn,dict(data,name='virtufold-subnet-'+key))
        row = dict(id=key,vnetId=parent['id'],name=label,cidr=str(cidr),networkId=net['id'],networkName=net['name'],mode=net['mode'],nic=net['nic'])
        try:
            save(state,'subnets',row)
        except Exception:
            remove_network(conn,net['id'])
            raise
        return row
    key = str(uuid.UUID(data['id']))
    row = next((s for s in subnets if s['id']==key),None)
    if row is None:
        raise ValueError('Subnet is not owned by this user.')
    if action == 'update-subnet':
        if row.get('deleting'):
            raise ValueError('Resume subnet removal before making changes.')
        if set(data) - {'id','name'}:
            raise ValueError('Only display name can change; replace subnet to change connectivity.')
        label = name(data['name'])
        if any(s['id']!=key and s['vnetId']==row['vnetId'] and s['name']==label for s in subnets):
            raise ValueError('Subnet name already exists.')
        row['name']=label
        save(state,'subnets',row)
        return row
    if action == 'remove-subnet':
        net=next((n for n in conn.listAllNetworks() if n.UUIDString()==row['networkId']),None)
        if net is None:
            if not row.get('deleting'):
                raise ValueError('Subnet network is missing; check its identity before removal.')
            record=state/'networks'/row['networkId']
            if record.exists():
                if record.read_text()!=row['networkName']:
                    raise ValueError('Subnet network identity changed.')
                record.unlink()
        else:
            if net.name()!=row['networkName'] or not describe(net)['managed']:
                raise ValueError('Subnet network identity changed.')
            row['deleting']=True
            save(state,'subnets',row)
            remove_network(conn,row['networkId'])
        (state/'subnets'/(key+'.json')).unlink()
        return True
    raise ValueError('Unsupported group operation')
