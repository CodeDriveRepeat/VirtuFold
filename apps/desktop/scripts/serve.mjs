import {hostProtection} from './host-protection.mjs';
import {vmWorkflowApi} from './vm-workflow-api.mjs';
import {hostCapacity,assessCapacity,saveReserve,requireCapacity,libvirtMachines} from './host-capacity.mjs';
import {Iac} from './iac.mjs';
import {CloudShell} from './cloud-shell.mjs';
import {describeLibvirtConsole,connectLibvirtConsole} from './libvirt-console.mjs';
import {sshServerPrerequisite} from './console.mjs';
import {RemoteConsoles} from './remote-console.mjs';
import {IsoChooser} from './iso-chooser.mjs';
import {hostDefaults} from './host-defaults.mjs';
import {operationQueue,vmKeys} from './operations.mjs';
import {requestReplay} from './request-replay.mjs';
import {contracts,requireOperation,failure,failureStatus} from './capabilities.mjs';
import {direct} from './direct.mjs';
import {OsLibrary} from './os-library.mjs';
import {selectedBackend} from './backend.mjs';
import {instanceFile,contactInstance,publishInstance,removeInstance,instanceRequest} from './app-instance.mjs';
import {reportStartupError} from './startup-error.mjs';
import {registerManager} from './update-quiescence.mjs';
import {inspectVmBackup} from './vm-backups.mjs';
import {updateStatus} from './update-management.mjs';
import {assertManagerReadiness,watchHealthParent} from './application-health.mjs';
import {homedir} from 'node:os';
const native = selectedBackend()==='direct';
import { localPeer } from './local-peer.mjs';
import { persistentVMs } from "./persistent-vms.mjs";
import { temporaryVMs } from "./temporary-vms.mjs";
import { resources } from "./resources.mjs";
import http from "node:http";
import { execFile,spawn } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { randomBytes } from "node:crypto";
const exec = promisify(execFile);
const root = path.resolve(fileURLToPath(new URL("../dist/", import.meta.url)));
const port = Number(process.env.VIRTUFOLD_PORT || 1422),
  origin = `http://127.0.0.1:${port}`,
  token = randomBytes(32).toString("hex");
const backend=native?'direct':'libvirt';
const quitting=process.argv.includes('--quit');
const updateHealth=process.argv.includes('--update-health');
let instancePath,releaseManager;
try{
  if(process.getuid?.()===0)throw Error('Run VirtuFold as your desktop user.');
  if(process.platform==='win32'){
    const {assertInstallerLaunchAllowed}=await import('./windows-installer-state.mjs');
    await assertInstallerLaunchAllowed(process.env.VIRTUFOLD_INSTALLED_BASE||fileURLToPath(new URL('../',import.meta.url)));
  }
  instancePath=await instanceFile(port);
  if(updateHealth&&(!process.send||!process.argv.includes('--no-open')))throw Error('Update health checks require the updater IPC channel and --no-open.');
  if(!updateHealth&&await contactInstance({file:instancePath,port,backend,action:quitting?'quit':'open'}))process.exit(0);
  if(quitting)throw Error('No running VirtuFold manager was found for this account and port.');
  releaseManager=await registerManager(homedir(),{health:updateHealth});
}catch(error){await reportStartupError(error);process.exit(1);}
let instance;
async function virsh(...args) {
  if (process.platform !== "linux")
    throw new Error("Live VM control currently requires Linux and libvirt.");
  return (
    await exec("/usr/bin/virsh", ["--connect", "qemu:///system", ...args], {
      timeout: ["vol-upload","vol-download"].includes(args[0]) ? 900000 : 15000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, LC_ALL: "C" },
    })
  ).stdout.trim();
}
const capabilities=native?contracts.direct:contracts.libvirt;
const mutate = operationQueue();
const replay = requestReplay();
const osLibrary=new OsLibrary();
const isoChooser=new IsoChooser();
const consoles=new RemoteConsoles({origin,ownerKey:token,sshPrerequisite:sshServerPrerequisite(),describe:id=>native?direct('remote-console',id):describeLibvirtConsole(id),connectEndpoint:connectLibvirtConsole});
const cloudShell=new CloudShell({origin,ownerKey:token});
const iac=new Iac({root:cloudShell.root,toolRoot:cloudShell.toolRoot,origin,ownerKey:token});
async function workflowInventory(){
 if(native)return direct('inventory');
 const result=JSON.parse((await exec('/usr/bin/python3',[fileURLToPath(new URL('./host.py',import.meta.url)),'inventory','{}'],{timeout:30000})).stdout);
 result.capacity=await hostCapacity({vir:virsh,machines:result.machines});return result;
}
const workflows=vmWorkflowApi({token,replay,header:'x-virtufold-token',directBackend:native,
 inventory:workflowInventory,list:()=>native?direct('list'):persistentVMs('list',null,{},virsh),
 perform:(action,id,data)=>mutate(async()=>{return native?direct(action,id,data):persistentVMs(action,id,data,virsh);},...vmKeys(action,id)),
 directory:path.join(homedir(),'Backups','VirtuFold','Scheduled'),
});

const pendingChanges=new Set();
let quitRequested=false;
const cannotQuit=()=>pendingChanges.size||workflows.busy||iac.busy?'A resource operation is still running. Wait for it to finish before quitting the manager.':'';
function requestQuit(){
  const error=cannotQuit();if(error)return error;
  quitRequested=true;return '';
}
const server = http.createServer(async (req, res) => {
  const styleNonce=randomBytes(16).toString('base64');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',`default-src 'self'; connect-src 'self' ws://127.0.0.1:${port}; img-src 'self' data: blob:; style-src 'self' 'nonce-${styleNonce}'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'`);
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  const json = (status, data, outcome) => {
    if(status===200 && req.url==="/api/host/inventory")data={...data,...hostDefaults()};
    if(status>=400)data={outcome:status===403?'denied':status===405||status===404?'unsupported':'failed',...data};
    else if(req.method!=='GET')data={...(data && typeof data==='object'?data:{result:data}),outcome:outcome||'succeeded'};
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  };
  if (
    req.headers.host !== `127.0.0.1:${port}` ||
    (req.headers.origin && req.headers.origin !== origin) ||
    req.headers["sec-fetch-site"] === "cross-site"
  )
    return json(403, { error: "Local requests only" });
  const changing=req.url?.startsWith('/api/')&&req.method!=='GET'&&req.url!=='/api/application/quit';
  if(changing)pendingChanges.add(req);
  try {
    if(quitRequested||stopping)return json(503,{error:'VirtuFold is stopping. Wait for it to close, then reopen the application.'});
    if(req.url?.startsWith('/instance/')){
      if(!instance)return json(503,{error:'The manager is still starting. Retry the launcher.'});
      const reply=await instanceRequest(req,instance,{open:openBrowser,requestQuit});
      if(req.url==='/instance/quit'&&reply.status===200)res.once('finish',stop);
      return json(reply.status,reply.body);
    }
    if (req.url?.startsWith('/api/')) {
      if ((process.platform==='linux'&&!(await localPeer(req.socket))&&!consoles.viewerAccess(req.url,req.headers['x-virtufold-key']))||(native&&process.platform!=='linux'&&req.headers['x-virtufold-key']!==token&&!consoles.viewerAccess(req.url,req.headers['x-virtufold-key']))) return json(403,{error:native?'Open VirtuFold with a valid launch or viewing link.':'The browser and VirtuFold must use the same Linux account.'});
      if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
        return json(403,{error:'Open VirtuFold directly.'});
      if (req.method !== 'GET' && req.headers.origin !== origin)
        return json(403,{error:'Invalid request origin'});
    }
    if(req.url==='/api/host/protection'&&req.method==='GET')return json(200,await hostProtection());
    if(req.url==='/api/application/updates'&&req.method==='GET')return json(200,await updateStatus({base:process.env.VIRTUFOLD_INSTALLED_BASE||fileURLToPath(new URL('../',import.meta.url))}));
    if(req.url==='/api/application/quit'){
      if(req.method!=='POST')return json(405,{error:'Unsupported method'});
      if(req.headers['x-virtufold-token']!==token)return json(403,{error:'Invalid owner session'});
      const error=requestQuit();if(error)return json(409,{error});
      res.once('finish',stop);
      return json(200,{accepted:true});
    }
    const iacReply=await iac.handle(req);if(iacReply)return json(200,iacReply);
    const workflowReply=await workflows.handle(req);if(workflowReply)return json(workflowReply.status,workflowReply.body);
    if(req.url==='/api/host/reserve'||req.url==='/api/host/preflight'){
      if(req.method!=='POST')return json(405,{error:'Unsupported method'});
      if(req.headers['x-virtufold-token']!==token)return json(403,{error:'Invalid owner session'});
      let body='';req.setEncoding('utf8');for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>16384)return json(413,{error:'Request too large'});}
      const data=JSON.parse(body||'{}');
      if(req.url.endsWith('/reserve'))return json(200,await mutate(()=>saveReserve(data),'resources'));
      const inventory=native?await direct('inventory'):{machines:await libvirtMachines(virsh)};
      const snapshot=native?inventory.capacity:await hostCapacity({vir:virsh,machines:inventory.machines});
      // Names only avoid counting an already-present plan item twice; mutation admission independently checks actual VM IDs.
      assessCapacity(snapshot,data.requests);
      const requests=data.requests.map(request=>{const existing=inventory.machines.find(vm=>vm.name===request.name);return existing?{cpu:existing.state==='shut off'?(request.cpu??0):Math.max(0,(request.cpu??0)-existing.cpu),ram:existing.state==='shut off'?(request.ram??0):Math.max(0,(request.ram??0)-existing.ram),size:0}:{...request}});
      return json(200,assessCapacity(snapshot,requests));
    }
    if(req.url==='/api/shell/open')return json(200,await cloudShell.open(req));
    if(req.url?.startsWith('/api/console/')){const result=await consoles.request(req);if(result)return json(200,result);return json(404,{error:'Unknown console operation'});}
    if(req.url?.startsWith('/api/iso-chooser')){
      if(req.method==='GET'&&req.url==='/api/iso-chooser'){
        const state=await isoChooser.snapshot(),library=await osLibrary.snapshot();
        return json(200,{...state,files:[...state.files,...library.downloads.filter(d=>d.status==='ready'&&d.file).map(d=>({file:d.file,name:d.name+' '+d.version+' (verified download)'}))]});
      }
      if(req.method!=='POST'||!['/api/iso-chooser/browse','/api/iso-chooser/remember'].includes(req.url))return json(405,{error:'Unavailable ISO chooser operation'});
      if(req.headers['x-virtufold-token']!==token)return json(403,{error:'Invalid request token'});
      let body='';req.setEncoding('utf8');for await(const chunk of req){body+=chunk;if(body.length>8192)return json(413,{error:'Request too large'});}
      const data=JSON.parse(body||'{}');
      return json(200,req.url.endsWith('/browse')?await isoChooser.browse():await isoChooser.remember(data.file));
    }
    if(req.url?.startsWith('/api/os-library')){
      if(req.method==='GET'&&req.url==='/api/os-library')return json(200,await osLibrary.snapshot());
      if(req.method==='GET'&&req.url==='/api/os-library/catalog')return json(200,{releases:await osLibrary.catalog()});
      const cancel=req.url.match(/^\/api\/os-library\/([a-f0-9-]{36})\/cancel$/);
      if(req.method!=='POST'||(!cancel&&req.url!=='/api/os-library/download'))return json(405,{error:'Unavailable ISO library operation'});
      if(req.headers['x-virtufold-token']!==token)return json(403,{error:'Invalid request token'});
      let body='';req.setEncoding('utf8');for await(const chunk of req){body+=chunk;if(body.length>8192)return json(413,{error:'Request too large'});}
      return json(200,cancel?osLibrary.cancel(cancel[1]):await osLibrary.start(JSON.parse(body||'{}').id),'pending');
    }
    const guestReady=req.url?.match(/^\/api\/persistent-vms\/([a-f0-9-]{36})\/cloud-ready$/);
    if(req.url==='/api/persistent-vms/cloud'||guestReady){
      if(req.method!=='POST')return json(405,{error:'Unsupported method'});
      if(req.headers['x-virtufold-token']!==token)return json(403,{error:'Invalid session'});
      const action=guestReady?'cloud-ready':'create-cloud';requireOperation(capabilities,'vm',action);
      let body='';req.setEncoding('utf8');for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>65536)return json(413,{error:'Request too large'});}
      const data=JSON.parse(body||'{}'),abort=new AbortController();res.once('close',()=>abort.abort());
      const operation=()=>native?direct(action,guestReady?.[1],{...data,signal:abort.signal}):persistentVMs(action,guestReady?.[1],data,virsh);
      return json(200,await (guestReady?operation():replay(req.headers['x-virtufold-request'],req.url,body,()=>mutate(operation,'resources'))));
    }
    if(req.url==='/api/persistent-vms/import'){
      if(req.method!=='POST')return json(405,{error:'Unsupported method'});
      if(req.headers['x-virtufold-token']!==token)return json(403,{error:'Invalid session'});
      let body='';req.setEncoding('utf8');for await(const chunk of req){body+=chunk;if(body.length>8192)return json(413,{error:'Request too large'});}
      const data=JSON.parse(body||'{}');
      return json(200,await mutate(()=>native?direct('import',null,data):persistentVMs('import',null,data,virsh),'resources'));
    }
    const backupCreate=req.url?.match(/^\/api\/persistent-vms\/([a-f0-9-]{36})\/backup-create$/);
    if(backupCreate||req.url==='/api/backups/verify'||req.url==='/api/backups/restore'){
      if(req.method!=='POST')return json(405,{error:'Unsupported method'});
      if(req.headers['x-virtufold-token']!==token)return json(403,{error:'Invalid owner session'});
      let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>8192)return json(413,{error:'Request too large'});}
      const data=JSON.parse(body||'{}');
      if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(key=>key!==(backupCreate?'destination':'bundle')))return json(400,{error:'Invalid backup request'});
      if(req.url==='/api/backups/verify')return json(200,(await inspectVmBackup(data.bundle,{backend:native?'direct-qemu':'libvirt'})).manifest);
      const action=backupCreate?'backup-create':'backup-restore';requireOperation(capabilities,'vm',action);
      return json(200,await replay(req.headers['x-virtufold-request'],req.url,body,()=>mutate(()=>native?direct(action,backupCreate?.[1]||null,data):persistentVMs(action,backupCreate?.[1]||null,data,virsh),...vmKeys(action,backupCreate?.[1]))));
    }
    const snapshotRoute=req.url?.match(/^\/api\/persistent-vms\/([a-f0-9-]{36})\/(snapshots|snapshot-create|snapshot-restore|snapshot-delete)$/);
    if(snapshotRoute){
      const [,id,action]=snapshotRoute;
      if(req.method===(action==='snapshots'?'GET':'POST')){
        if(req.method==='POST'&&req.headers['x-virtufold-token']!==token)return json(403,{error:'Invalid session'});
        let body='';for await(const chunk of req){body+=chunk;if(body.length>8192)return json(413,{error:'Request too large'});}
        return json(200,await mutate(()=>native?direct(action,id,JSON.parse(body||'{}')):persistentVMs(action,id,JSON.parse(body||'{}'),virsh),...vmKeys(action,id)));
      }
      return json(405,{error:'Unsupported method'});
    }
    if(native){
      if(req.method==='GET'){
        if(req.url==='/api/session'){res.setHeader('X-VirtuFold-Replay','native-resources-v1');return json(200,{token});}
        if(req.url==='/api/host/inventory'){res.setHeader('X-VirtuFold-Replay','native-resources-v1');return json(200,await direct('inventory'));}
        if(req.url==='/api/persistent-vms')return json(200,await direct('list'));
      }
      const networkRoute=req.url.match(/^\/api\/host\/(network|remove-network|update-vlan|vnet|remove-vnet|subnet|remove-subnet|disk|attach|detach|remove-disk|nic|update-nic|remove-nic|attach-nic|detach-nic)$/);
      const route=req.url.match(/^\/api\/(?:persistent-vms|vms)\/([a-f0-9-]{36})\/(start|shutdown|reboot|console|configure|rdp|mount|eject|remove)$/);
      if(req.method==='POST' && (route||networkRoute||req.url==='/api/persistent-vms')){
        if(req.headers['x-virtufold-token']!==token)return json(403,{error:'Invalid request token'});
        let body='';
        req.setEncoding('utf8');
        for await(const chunk of req){body+=chunk;if(body.length>8192)return json(413,{error:'Request too large'})}
        const action=networkRoute?.[1]||route?.[2]||'create';
        requireOperation(capabilities,networkRoute?'host':'vm',action);
        const data=JSON.parse(body||'{}');
        return json(200,await replay(req.headers['x-virtufold-request'],req.url,body,()=>mutate(()=>direct(action,route?.[1],data), ...vmKeys(action,route?.[1]||(['attach','detach','attach-nic','detach-nic'].includes(action)?data.id:undefined)))), ['start','shutdown','reboot'].includes(action)?'pending':'succeeded');
      }
      if(req.url.startsWith('/api/'))return json(405,{error:'Unavailable on this backend'});
    }
    const host = req.url?.match(
      /^\/api\/host\/(inventory|network|remove-network|update-vlan|vnet|update-vnet|remove-vnet|subnet|update-subnet|remove-subnet|disk|attach|detach|remove-disk)$/,
    );
    if (host) {
      requireOperation(capabilities,"host",host[1]);
      const read = host[1] === "inventory";
      if (req.method !== (read ? "GET" : "POST"))
        return json(405, { error: "Invalid method" });
      if (
        !read &&
        (req.headers["x-virtufold-token"] !== token ||
          req.headers.origin !== origin)
      )
        return json(403, { error: "Invalid session" });
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 8192)
          return json(413, { error: "Request too large" });
      }
      const operation = async () => {
        if(host[1]==='disk'){const data=JSON.parse(body||'{}');if(!Number.isInteger(data.size)||data.size<1||data.size>512)throw Error('Disk size must be 1 to 512 GiB.');await requireCapacity({vir:virsh,machines:await libvirtMachines(virsh)},{size:data.size});}
        return JSON.parse(
          (
            await exec(
              "/usr/bin/python3",
              [
                fileURLToPath(new URL("./host.py", import.meta.url)),
                host[1],
                body || "{}",
              ],
              { timeout: 30000 },
            )
          ).stdout,
        );
      };
      const data=JSON.parse(body||'{}');
      const result=await (read ? operation() : mutate(operation,'resources',
        ['attach','detach'].includes(host[1]) && 'vm:'+data.id));
      if(read)result.capacity=await hostCapacity({vir:virsh,machines:result.machines});
      return json(200,result);
    }
    const persistent = req.url?.match(
      /^\/api\/persistent-vms(?:\/([a-f0-9-]{36})\/(start|shutdown|reboot|console|configure|configure-console|rdp|mount|eject|remove))?$/,
    );
    if (persistent) {
      requireOperation(capabilities,"vm",req.method==="GET"?"list":persistent[2]||"create");
      if (req.method === "GET" && !persistent[1])
        return json(200, await persistentVMs("list", null, null, virsh));
      if (req.method !== "POST")
        return json(405, { error: "Unsupported method" });
      if (
        req.headers["x-virtufold-token"] !== token ||
        req.headers.origin !== origin
      )
        return json(403, { error: "Invalid session" });
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 8192)
          return json(413, { error: "Request too large" });
      }
      return json(
        200,
        await mutate(() =>
          persistentVMs(
            persistent[2] || "create",
            persistent[1],
            JSON.parse(body || "{}"),
            virsh,
          ),
          ...vmKeys(persistent[2]||'create',persistent[1]),
        ),
        ['start','shutdown','reboot'].includes(persistent[2])?'pending':'succeeded',
      );
    }
    const vmRoute = req.url?.match(
      /^\/api\/temporary-vms(?:\/([a-f0-9-]{36}))?$/,
    );
    if (vmRoute) {
      requireOperation(capabilities,"temporaryVM",req.method);
      if (!["GET", "POST", "DELETE"].includes(req.method))
        return json(405, { error: "Unsupported method" });
      if (req.method !== "GET" && req.headers["x-virtufold-token"] !== token)
        return json(403, { error: "Invalid session" });
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 8192) throw Error("Request too large");
      }
      const operation = () =>
        temporaryVMs(
          req.method,
          vmRoute[1],
          body ? JSON.parse(body) : {},
          virsh,
          resources,
        );
      return json(
        200,
        await (req.method === "GET" ? operation() : mutate(operation,"resources",vmRoute[1]&&"vm:"+vmRoute[1])),
      );
    }
    const resourceRoute = req.url?.match(
      /^\/api\/resources\/(network|disk)(?:\/([a-f0-9-]{36}))?$/,
    );
    if (resourceRoute) {
      requireOperation(capabilities,"resource",req.method);
      if (!["GET", "POST", "DELETE"].includes(req.method))
        return json(405, { error: "Unsupported method" });
      if (req.method !== "GET" && req.headers["x-virtufold-token"] !== token)
        return json(403, { error: "Invalid session" });
      const operation = () =>
        resources(req.method, resourceRoute[1], resourceRoute[2], virsh);
      return json(
        200,
        await (req.method === "GET" ? operation() : mutate(operation)),
      );
    }
    if (req.url === "/api/session" && req.method === "GET")
      return json(200, { token });
    if (req.url === "/api/vms" && req.method === "GET") {
      const ids = (await virsh("list", "--all", "--uuid"))
        .split("\n")
        .filter(Boolean);
      const rows = await Promise.all(
        ids.map(async (id) => ({
          id,
          name: await virsh("domname", id),
          state: await virsh("domstate", id),
        })),
      );
      return json(200, rows);
    }
    const match = req.url?.match(
      /^\/api\/vms\/([a-f0-9-]{36})\/(start|shutdown|console)$/,
    );
    if (match && req.method === "POST") {
      if (req.headers["x-virtufold-token"] !== token)
        return json(403, { error: "Invalid session" });
      requireOperation(capabilities,"vm",match[2]);
      await mutate(async()=>{
        if(match[2]!=='console'){if(match[2]==='start'){const machines=await libvirtMachines(virsh),vm=machines.find(vm=>vm.id===match[1]);if(!vm)throw Error('VM unavailable');await requireCapacity({vir:virsh,machines},{cpu:vm.cpu,ram:vm.ram})}return virsh(match[2],match[1]);}
        const state=await virsh('domstate',match[1]);if(state!=='running')throw Error('Start the VM before opening its console.');
        const viewer=spawn('/usr/bin/virt-viewer',['--connect','qemu:///system',match[1]],{stdio:'ignore',detached:true});
        await new Promise((resolve,reject)=>{viewer.once('spawn',resolve);viewer.once('error',reject);});viewer.unref();
      }, ...vmKeys(match[2],match[1]));
      return json(200, { accepted: true }, "pending");
    }
    if (req.url?.startsWith("/api/"))
      return json(404, { error: "Unknown operation" });
    if (req.method !== "GET") return json(405, { error: "Method not allowed" });
    const pathname = decodeURIComponent(new URL(req.url, origin).pathname);
    const viewerPage=/^\/console\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(pathname);
    const file = path.resolve(
      root,
      "." + (pathname === "/"||viewerPage ? "/index.html" : pathname),
    );
    if (!file.startsWith(root + path.sep))
      return json(403, { error: "Invalid path" });
    let data = await readFile(file);
    if(path.extname(file)==='.html')data=Buffer.from(data.toString().replace('<head>','<head><meta name="virtufold-style-nonce" content="'+styleNonce+'">'));
    res.writeHead(200, {
      "Content-Type":
        {
          ".html": "text/html",
          ".js": "text/javascript",
          ".css": "text/css",
          ".svg": "image/svg+xml",
        }[path.extname(file)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    });
    res.end(data);
  } catch (error) {
    const result=failure(error);
    json(failureStatus[result.outcome]||500,result);
  }finally{if(changing)pendingChanges.delete(req);}
});
server.once('close',()=>{void releaseManager?.().catch(error=>console.error('Manager ownership cleanup:',error.message));});
consoles.attach(server);
cloudShell.attach(server);
let stopping=false;
async function stop(){
  if(stopping)return;stopping=true;
  // Remove our handoff while we still own the listening port, before another
  // launcher can publish a replacement descriptor on the same port.
  if(instance)await removeInstance(instancePath,instance).catch(error=>console.error('Instance cleanup:',error.message));
  for(const {job} of osLibrary.active.values())osLibrary.cancel(job.id);
  workflows.scheduler.stop();cloudShell.close();consoles.close();server.close();
  // Do not terminate detached VM supervisors. The manager's idle HTTP clients
  // must not prevent an explicit quit or upgrade shutdown from completing.
  server.closeIdleConnections();
  const timer=setTimeout(()=>server.closeAllConnections(),1000);timer.unref();
}
process.once('SIGTERM',stop);process.once('SIGINT',stop);
function openBrowser() {
  const url = native ? origin + "/#" + token : origin;
  const [bin, args] =
    process.platform === "win32"
      ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [origin]];
  return exec(bin, args).catch((error) =>
    console.error("Open", origin, error.message),
  );
}
async function startManager(){try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  if(!updateHealth&&native)workflows.scheduler.start();
  if(!updateHealth)instance=await publishInstance({file:instancePath,port,backend,secret:token});
  console.log(`VirtuFold: ${origin}`);
  if(updateHealth){
    const stopWatching=watchHealthParent(stop);server.once('close',stopWatching);
    await assertManagerReadiness({origin,token,native});
    process.send({type:'virtufold-update-ready',backend,pid:process.pid});
  }else if(!process.argv.includes('--no-open'))await openBrowser();
}catch(error){
  if(error.code==='EADDRINUSE'&&!updateHealth){
    // A concurrent first launch may be between bind and descriptor publication.
    let handedOff=false;
    for(let attempt=0;attempt<5&&!handedOff;attempt++){
      await new Promise(resolve=>setTimeout(resolve,100));
      handedOff=await contactInstance({file:instancePath,port,backend});
    }
    if(!handedOff)throw Error(`Port ${port} is already occupied. No authenticated VirtuFold manager was found for this account. Close the conflicting application or set another VIRTUFOLD_PORT.`);
  }else{if(server.listening)stop();throw error;}
}}
try{await startManager();}catch(error){await reportStartupError(error);process.exitCode=1;}finally{if(!server.listening)await releaseManager?.();}
