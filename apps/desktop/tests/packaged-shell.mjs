import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {stat,mkdtemp,rm,readFile} from 'node:fs/promises';
const root=path.resolve(process.argv[2]);
const platform=process.platform==='win32'?'windows':process.platform==='darwin'?'darwin':'linux',arch=process.arch==='x64'?'amd64':'arm64';
for(const file of ['tools/PROVIDER_NOTICES.txt','tools/opentofu/LICENSE','tools/opentofu/THIRD_PARTY_NOTICES.txt','tools/opentofu/provenance.json','tools/opentofu/source/opentofu_1.13.13_source.zip','tools/opentofu/source/dependency-updates.patch','tools/examples/README.md','tools/examples/network-only/main.tf','tools/examples/network-vm/main.tf','tools/examples/two-vm-lab/main.tf','tools/examples/vm-with-devices/main.tf',`tools/providers/registry.opentofu.org/codedriverepeat/virtufold/0.5.0/${platform}_${arch}/terraform-provider-virtufold_v0.5.0${process.platform==='win32'?'.exe':''}`])assert((await stat(path.join(root,file))).size>0,'Missing packaged IaC file: '+file);
const {spawn}=createRequire(path.join(root,'shell-probe.cjs'))('node-pty');
const terminal=spawn(process.execPath,['-e','console.log("VF_PACKAGED_PTY")'],{cwd:root,cols:80,rows:24,name:'xterm-256color',env:{...process.env}});
try{
 await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Packaged PTY timeout')),10000);terminal.onData(data=>{output+=data;});terminal.onExit(({exitCode})=>{clearTimeout(timer);try{assert.equal(exitCode,0);assert(output.includes('VF_PACKAGED_PTY'),'Packaged PTY output missing');resolve();}catch(e){reject(e);}});});
 console.log('PASS packaged PTY: staged Node loads the staged native addon and executes a child process');
}finally{terminal.kill();}

const ssh=createRequire(path.join(root,'shell-probe.cjs'))('ssh2');
assert(!(ssh.utils.parseKey(ssh.utils.generateKeyPairSync('ed25519').public) instanceof Error));
const seed=await mkdtemp(path.join(tmpdir(),'virtufold-packaged-seed-'));
try{
 const target=path.join(seed,'cloud-init.iso'),tool=path.join(root,'tools/virtufold-seed'+(process.platform==='win32'?'.exe':''));
 const result=spawnSync(tool,[target],{input:JSON.stringify({'user-data':'#cloud-config\nhostname: fixture\n','meta-data':'instance-id: fixture\n','network-config':'version: 2\n'}),encoding:'utf8',timeout:10000});
 assert.equal(result.status,0,result.stderr);const bytes=await readFile(target);assert.equal(bytes.subarray(32769,32774).toString(),'CD001');
 console.log('PASS staged SSH implementation and native NoCloud media helper');
}finally{await rm(seed,{recursive:true,force:true})}

const tofu=path.join(root,'tools/opentofu',process.platform==='win32'?'tofu.exe':'tofu'),version=spawnSync(tofu,['version','-json'],{encoding:'utf8',timeout:10000});assert.equal(version.status,0,version.stderr);assert.equal(JSON.parse(version.stdout).terraform_version,'1.13.13+virtufold.1');console.log('PASS bundled OpenTofu executes with the pinned version');

const provenance=JSON.parse(await readFile(path.join(root,'tools/opentofu/provenance.json'),'utf8'));for(const [file,expected] of [['source/opentofu_1.13.13_source.zip',provenance.sha256],['source/dependency-updates.patch',provenance.patchSha256]])assert.equal(createHash('sha256').update(await readFile(path.join(root,'tools/opentofu',file))).digest('hex'),expected);
const human=spawnSync(tofu,['-version'],{encoding:'utf8',timeout:10000});assert.equal(human.status,0,human.stderr);assert(human.stdout.includes('OpenTofu v1.13.13+virtufold.1'));
