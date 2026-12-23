import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {discover,checksums,sourceResponse,trustedUrl} from '../scripts/os-catalog.mjs';
import {OsLibrary} from '../scripts/os-library.mjs';

const payload=Buffer.from('disposable ISO download fixture');
const sha256=createHash('sha256').update(payload).digest('hex');
const release={id:'ubuntu',name:'Ubuntu Desktop',version:'26.10',arch:'x86_64',filename:'ubuntu-26.10-desktop-amd64.iso',sha256,url:'https://releases.ubuntu.com/26.10/ubuntu-26.10-desktop-amd64.iso',source:'fixture',size:payload.length};
async function completed(library,id){for(let n=0;n<100;n++){const row=(await library.snapshot()).downloads.find(d=>d.id===id);if(row&&!library.active.has(id)&&!['downloading','verifying'].includes(row.status))return row;await delay(10);}throw Error('Download did not settle');}
async function directory(t){const dir=await mkdtemp(path.join(tmpdir(),'virtufold-os-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}

test('release discovery chooses stable x86-64 images and parses GNU/BSD checksum formats',async()=>{
 assert.deepEqual(checksums(`${sha256} *installer.iso\nSHA256 (bsd.iso) = ${sha256}`),[{filename:'installer.iso',sha256},{filename:'bsd.iso',sha256}]);
 const ubuntu=await discover('ubuntu',async url=>url.endsWith('meta-release-lts')?'Dist: resolute\nVersion: 26.04.1 LTS\nSupported: 1\n\nDist: future\nVersion: 28.04 LTS\nSupported: 0\n':url.endsWith('.com/')?'<a href="26.04.1/">LTS</a><a href="26.10/">interim</a><a href="28.04/">future</a>':`${sha256} *ubuntu-26.04.1-desktop-amd64.iso\n${sha256} *ubuntu-26.04.1-live-server-amd64.iso`);
 assert.equal(ubuntu.version,'26.04.1');assert.equal(ubuntu.filename,'ubuntu-26.04.1-desktop-amd64.iso');
 const fedora=await discover('fedora',async()=>JSON.stringify([{version:'99 Beta',arch:'x86_64',variant:'Workstation',link:'https://download.fedoraproject.org/test/Live.iso',sha256},{version:'99',arch:'x86_64',variant:'Workstation',link:'https://download.fedoraproject.org/pub/fedora/linux/releases/test/99/Workstation/x86_64/iso/Fedora-Workstation-Live-99_Beta.iso',sha256},{version:'44',arch:'x86_64',variant:'Workstation',link:'https://download.fedoraproject.org/pub/fedora/linux/releases/44/Workstation/x86_64/iso/Fedora-Workstation-Live.iso',sha256,size:42}]));
 assert.equal(fedora.version,'44');assert.match(fedora.url,/^https:\/\/dl\.fedoraproject.org\//);
 const bsd=await discover('freebsd',async url=>url.endsWith('ISO-IMAGES/')?'<a href="15.2/">release</a>':`SHA256 (FreeBSD-15.2-RELEASE-amd64-disc1.iso) = ${sha256}`);
 assert.equal(bsd.filename,'FreeBSD-15.2-RELEASE-amd64-disc1.iso');
});

test('catalog and redirects cannot select arbitrary URLs or local services',async()=>{
 for(const url of ['http://releases.ubuntu.com/x','https://127.0.0.1/x','https://releases.ubuntu.com:42/x','https://user@releases.ubuntu.com/x'])assert.throws(()=>trustedUrl(url));
 await assert.rejects(sourceResponse(release.url,{fetchImpl:async()=>new Response(null,{status:302,headers:{location:'http://127.0.0.1:1422/api/session'}})}),/supported HTTPS/);
});

test('only verified downloads become usable; completed files survive restart and are never overwritten',async t=>{
 const dir=await directory(t),library=new OsLibrary({directory:dir,resolve:async()=>release,response:async()=>new Response(payload,{headers:{'content-length':String(payload.length)}})});
 const {id}=await library.start('ubuntu'),row=await completed(library,id);
 assert.equal(row.status,'ready');assert.deepEqual(await readFile(row.file),payload);
 assert.equal((await new OsLibrary({directory:dir}).snapshot()).downloads[0].status,'ready');
 await assert.rejects(library.start('ubuntu'),/not be overwritten/);
 await writeFile(row.file,'changed');assert.equal((await library.snapshot()).downloads[0].status,'missing');
});

test('checksum failures and cancellations never publish partial ISOs',async t=>{
 const dir=await directory(t),bad=new OsLibrary({directory:dir,resolve:async()=>release,response:async()=>new Response(Buffer.alloc(payload.length))});
 const failed=await completed(bad,(await bad.start('ubuntu')).id);assert.equal(failed.status,'failed');assert.match(failed.error,/SHA-256/);await assert.rejects(access(path.join(dir,release.filename)));
 const pending=new OsLibrary({directory:dir,resolve:async()=>release,response:async(url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))});
 const {id}=await pending.start('ubuntu');pending.cancel(id);assert.equal((await completed(pending,id)).status,'cancelled');await assert.rejects(access(path.join(dir,release.filename)));
});
