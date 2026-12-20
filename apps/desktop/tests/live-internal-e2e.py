import socket, threading, sys
import xml.etree.ElementTree as ET
import os, pathlib, subprocess as s, tempfile, shutil, time, json, hashlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'scripts'))
import host
conn=host.libvirt.open('qemu:///system')
network_id=None
repo=pathlib.Path(__file__).resolve().parents[1]/'test-evidence'; repo.mkdir(exist_ok=True); base=pathlib.Path(tempfile.mkdtemp(prefix='virtufold-internal-',dir='/tmp')); os.chmod(base,0o755)
name=base.name; net=name+'-net'; vms=[name+'-a',name+'-b']; evidence={'directory':str(base),'network':net,'vms':vms,'checks':{}}
def run(*args): return s.check_output(args,text=True,stderr=s.STDOUT)
def vir(*args):return run('virsh','-c','qemu:///system',*args)
root=pathlib.Path(os.getenv('VIRTUFOLD_KERNEL_ROOT',pathlib.Path.home()/'repos/artifacts/tavru-mvp/root')); ver='6.12.115+deb13.1-amd64'; kernel=root/'boot'/('vmlinuz-'+ver)
evidence['kernel']=str(kernel); evidence['kernel_sha256']=hashlib.sha256(kernel.read_bytes()).hexdigest()
try:
 shutil.copy(kernel,base/'kernel'); ir=base/'initroot'; ir.mkdir()
 for p in ['bin','dev','proc','sys','modules']: (ir/p).mkdir()
 shutil.copy('/usr/bin/busybox',ir/'bin/busybox')
 mods=[]
 for m in ['virtio_pci','virtio_net','virtio_blk']:
  for line in run('modprobe','--show-depends','-d',str(root),'-S',ver,m).splitlines():
   if line.startswith('insmod '):
    file=pathlib.Path(line.split()[1]); target=ir/'modules'/file.name.replace('.xz','');
    if target.name not in mods:
     target.write_bytes(s.check_output(['xz','-dc',str(file)])); mods.append(target.name)
 for idx,vm in enumerate(vms):
  init='''#!/bin/busybox sh
/bin/busybox --install -s /bin
mount -t proc proc /proc
mount -t sysfs sysfs /sys
mount -t devtmpfs devtmpfs /dev
'''+''.join('insmod /modules/'+m+'\n' for m in mods)+f'''
ip link set lo up
ip link set eth0 up
cat > /dhcp.sh <<'HOOK'
#!/bin/busybox sh
case "$1" in
 bound|renew)
 ip addr flush dev "$interface"
 ip addr add "$ip/24" dev "$interface"
 echo "DHCP_ADDRESS=$ip DHCP_ROUTER=$router"
 [ -z "$router" ] && echo VIRTUFOLD_NO_ROUTER_PASS
 ;;
esac
HOOK
chmod +x /dhcp.sh
udhcpc -i eth0 -r 10.246.217.{idx+10} -s /dhcp.sh -n -q -t 5
ip -4 addr show eth0 | grep '10.246.217.' && echo VIRTUFOLD_DHCP_PASS
ip route show
if ip route show | grep -q "^default"; then echo VIRTUFOLD_DEFAULT_FOUND; else echo VIRTUFOLD_NO_DEFAULT_PASS; fi
sleep 12
ping -c 3 -W 3 10.246.217.{11-idx} && echo VIRTUFOLD_PING_PASS || echo VIRTUFOLD_PING_FAIL
echo 'virtufold-guest-{idx}-disk-payload' > /payload
dd if=/payload of=/dev/vda bs=512 conv=sync,fsync
sync
dd if=/dev/vda of=/readback bs=512 count=1
head -c $(wc -c < /payload) /readback > /actual
cmp /payload /actual && echo VIRTUFOLD_DISK_PASS || echo VIRTUFOLD_DISK_FAIL
echo VIRTUFOLD_DONE
sleep 120
poweroff -f
'''
  (ir/'init').write_text(init); (ir/'init').chmod(0o755)
  with open(base/(vm+'.cpio'),'wb') as f:s.run('find . -print0 | cpio --null -o --format=newc',shell=True,cwd=ir,stdout=f,check=True,stderr=s.DEVNULL)
  run('qemu-img','create','-f','qcow2',str(base/(vm+'.qcow2')),'64M')
 result=host.execute(conn,'network',{'name':net,'mode':'internal','cidr':'10.246.217.0/24'})
 network_id=result['id']; evidence['network_details']=result
 network_xml=conn.networkLookupByUUIDString(network_id).XMLDesc(0)
 assert ET.fromstring(network_xml).find('forward') is None
 evidence['no_forward']=True
 (repo/(net+'.xml')).write_text(network_xml)
 handles={}
 buffers={}
 def collect(vm,listener):
  conn,_=listener.accept()
  with conn:
   while True:
    chunk=conn.recv(65536)
    if not chunk:break
    buffers[vm]+=chunk.decode(errors="replace")
  listener.close()
 for vm in vms:
  listener=socket.socket(); listener.bind(("127.0.0.1",0)); listener.listen(1); port=listener.getsockname()[1]; buffers[vm]=""
  threading.Thread(target=collect,args=(vm,listener),daemon=True).start()
  xml=f'''<domain type="kvm"><name>{vm}</name><memory unit="MiB">256</memory><vcpu>1</vcpu><os><type arch="x86_64">hvm</type><kernel>{base}/kernel</kernel><initrd>{base}/{vm}.cpio</initrd><cmdline>console=ttyS0 panic=1</cmdline></os><devices><disk type="file" device="disk"><driver name="qemu" type="qcow2"/><source file="{base}/{vm}.qcow2"/><target dev="vda" bus="virtio"/></disk><interface type="network"><source network="{net}"/><model type="virtio"/></interface><serial type="tcp"><source mode="connect" host="127.0.0.1" service="{port}"/><protocol type="raw"/><target port="0"/></serial></devices></domain>'''
  (base/(vm+'.log')).touch(); (base/(vm+'.log')).chmod(0o644); handles[vm]=open(base/(vm+'.log'))
  (base/(vm+'.xml')).write_text(xml);vir('create',str(base/(vm+'.xml')))
 for attempt in range(60):
  logs=[]
  for vm in vms:
   logs.append(buffers[vm])
  if all('VIRTUFOLD_DONE' in log for log in logs):break
  time.sleep(2)
 for vm,log in zip(vms,logs):
  (repo/(vm+'.log')).write_text(log);evidence['checks'][vm]={'ping':'VIRTUFOLD_PING_PASS' in log,'disk':'VIRTUFOLD_DISK_PASS' in log,'dhcp':'VIRTUFOLD_DHCP_PASS' in log,'no_default_route':'VIRTUFOLD_NO_DEFAULT_PASS' in log,'no_dhcp_router':'VIRTUFOLD_NO_ROUTER_PASS' in log}
 assert all(all(check.values()) for check in evidence['checks'].values()),evidence['checks']
finally:
 for vm in vms:
  try:vir('destroy',vm)
  except s.CalledProcessError:pass
 if network_id: host.execute(conn,'remove-network',{'id':network_id})
 conn.close()
 shutil.rmtree(base)
 evidence['cleanup']={'files_absent':not base.exists(),'domains_absent':all(vm not in vir('list','--all','--name').splitlines() for vm in vms),'network_absent':net not in vir('net-list','--all','--name').splitlines()}
 (repo/'internal-e2e-result.json').write_text(json.dumps(evidence,indent=2));print(json.dumps(evidence,indent=2))
