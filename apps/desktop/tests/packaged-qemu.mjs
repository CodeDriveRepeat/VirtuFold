import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
const root=path.resolve(process.argv[2]);
const bin=name=>path.join(root,name+(process.platform==='win32'?'.exe':''));
const cwd=mkdtempSync(path.join(tmpdir(),'virtufold-runtime-'));
const opts={cwd,timeout:30000,encoding:'utf8'};
try {
  execFileSync(bin('qemu-img'),['create','-f','qcow2','disk.qcow2','64M'],opts);
  const firmware=process.platform==='darwin'?['-L',path.join(root,'share')]:[];
  const guest=spawn(bin('qemu-system-x86_64'),[
    ...firmware,'-accel','tcg','-display','none','-S','-nic','user,model=virtio-net-pci',
    '-drive','file=disk.qcow2,format=qcow2,if=virtio','-qmp','stdio'
  ],{cwd,timeout:30000,stdio:['pipe','pipe','inherit']});
  const exit=once(guest,'close');
  const lines=createInterface({input:guest.stdout});
  try {
    const messages=lines[Symbol.asyncIterator]();
    async function reply(){
      for(;;){
        const {value,done}=await messages.next();
        assert.ok(!done,'QEMU closed its monitor');
        const msg=JSON.parse(value);
        if(!msg.event)return msg;
      }
    }
    assert.ok((await reply()).QMP);
    for(const execute of ['qmp_capabilities','query-status','quit']){
      guest.stdin.write(JSON.stringify({execute})+'\n');
      const msg=await reply();
      assert.ok('return' in msg,JSON.stringify(msg));
      if(execute==='query-status')assert.equal(msg.return.running,false);
    }
    assert.equal((await exit)[0],0);
  } finally {
    if(guest.exitCode===null)guest.kill();
    await exit;
  }
} finally {rmSync(cwd,{recursive:true,force:true})}
