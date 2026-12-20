import socket, threading
import os, pathlib, subprocess as s, tempfile, shutil, time, json, hashlib
repo=pathlib.Path(__file__).resolve().parents[1]/'test-evidence'; repo.mkdir(exist_ok=True); base=pathlib.Path(tempfile.mkdtemp(prefix='virtufold-e2e-',dir='/tmp')); os.chmod(base,0o755)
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
ip addr add 10.253.249.{idx+1}/24 dev eth0
sleep 12
ping -c 3 -W 3 10.253.249.{2-idx} && echo VIRTUFOLD_PING_PASS || echo VIRTUFOLD_PING_FAIL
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
  pass
 buffers={}; ports=[]
 def collect(vm,listener):
  conn,_=listener.accept()
  with conn:
   while True:
    chunk=conn.recv(65536)
    if not chunk:break
    buffers[vm]+=chunk.decode(errors="replace")
  listener.close()
 for vm in vms:
  listener=socket.socket();listener.bind(("127.0.0.1",0));listener.listen(1);ports.append(listener.getsockname()[1]);buffers[vm]=""
  threading.Thread(target=collect,args=(vm,listener),daemon=True).start()
 config={'kernel':str(base/'kernel'),'initrds':[str(base/(vm+'.cpio')) for vm in vms],'ports':ports,'result':str(base/'ui-result.json'),'done':str(base/'done')}
 (base/'config.json').write_text(json.dumps(config))
 driver=s.Popen(['node','tests/live-ui.mjs',str(base/'config.json')])
 for attempt in range(60):
  logs=[]
  for vm in vms:
   logs.append(buffers[vm])
  if all('VIRTUFOLD_DONE' in log for log in logs):break
  time.sleep(2)
 for vm,log in zip(vms,logs):
  (repo/(vm+'.log')).write_text(log);evidence['checks'][vm]={'ping':'VIRTUFOLD_PING_PASS' in log,'disk':'VIRTUFOLD_DISK_PASS' in log}
 (base/'done').touch(); driver.wait(timeout=60)
 assert driver.returncode==0
 evidence['ui']=json.loads((base/'ui-result.json').read_text())
 assert all(all(check.values()) for check in evidence['checks'].values()),evidence['checks']
finally:
 if 'driver' in locals() and driver.poll() is None:
  (base/'done').touch(); driver.wait(timeout=60)
 if (base/'ui-result.json').exists(): evidence['ui']=json.loads((base/'ui-result.json').read_text())
 ui=evidence.get('ui',{})
 domains=vir('list','--all','--name').splitlines(); networks=vir('net-list','--all','--name').splitlines()
 evidence['cleanup']={'domains_absent':all(vm not in domains for vm in ui.get('vms',[])), 'network_absent':ui.get('network') not in networks,'resource_files_absent':all(not pathlib.Path(r['dir']).exists() for kind in ['vms','disks','networks'] for r in ui.get('resources',{}).get(kind,[]))}
 shutil.rmtree(base);evidence['cleanup']['boot_artifacts_absent']=not base.exists()
 (repo/'live-ui-result.json').write_text(json.dumps(evidence,indent=2));print(json.dumps(evidence,indent=2))
 assert all(evidence['cleanup'].values()), 'Cleanup incomplete'
