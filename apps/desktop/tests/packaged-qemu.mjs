import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
const root=path.resolve(process.argv[2]);
const bin=name=>path.join(root,name+(process.platform==='win32'?'.exe':''));
const cwd=mkdtempSync(path.join(tmpdir(),'veyra-runtime-'));
const opts={cwd,timeout:30000,encoding:'utf8'};
try {
  execFileSync(bin('qemu-img'),['create','-f','qcow2','disk.qcow2','64M'],opts);
  const firmware=process.platform==='darwin'?['-L',path.join(root,'share')]:[];
  const result=execFileSync(bin('qemu-system-x86_64'),[
    ...firmware,'-accel','tcg','-display','none','-S','-nic','user,model=virtio-net-pci',
    '-drive','file=disk.qcow2,format=qcow2,if=virtio','-qmp','stdio'
  ],{...opts,input:'{"execute":"qmp_capabilities"}\n{"execute":"query-status"}\n{"execute":"quit"}\n'});
  assert.match(result,/"running"\s*:\s*false/);
  assert.doesNotMatch(result,/"error"\s*:/);
} finally {rmSync(cwd,{recursive:true,force:true})}
