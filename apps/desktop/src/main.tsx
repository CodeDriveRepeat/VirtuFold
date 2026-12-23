import {CloudShell} from './CloudShell';
import {ConsoleViewer} from './RemoteConsole';
import {TemporaryVMs} from './TemporaryVMs';
import {IsoChooser} from './IsoChooser';
import {DirectNetworks,networkConnections} from "./DirectNetworks";
import {NetworkInterfaces} from './NetworkInterfaces';
import {apiFetch} from "./local";
import React, { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Boxes,
  Check,
  HardDrive,
  House,
  Image,
  Moon,
  Network,
  Plus,
  Monitor,
  Server,
  Upload,
  ArrowUpRight,
  RefreshCw,
  ChevronRight,
  Settings,
  SquareTerminal,
  Sun,
  SunMoon,
} from "lucide-react";
import "./style.css";
import { PersistentVMs } from "./PersistentVMs";
import {OsLibrary} from './OsLibrary';
import { HostCapacity } from "./HostCapacity";
import { HostResources } from "./HostResources";

type Theme = "dark" | "light" | "contrast";
type Page =
  | "Lab Overview"
  | "Virtual Machines"
  | "Virtual Networks"
  | "Subnets"
  | "Network interfaces"
  | "Disks"
  | "Images"
  | "Settings";
function ThemeMenu({
  theme,
  open,
  setOpen,
  changeTheme,
}: {
  theme: Theme;
  open: boolean;
  setOpen: (open: boolean) => void;
  changeTheme: (theme: Theme) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  return (
    <div className="theme-menu" onKeyDown={(event) => {
      if (event.key === "Escape" && open) {
        event.preventDefault();
        close();
      }
    }}>
      <button
        ref={trigger}
        className="icon-button"
        aria-label="Choose theme"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {theme === "dark" ? (
          <Sun />
        ) : theme === "light" ? (
          <Moon />
        ) : (
          <SunMoon />
        )}
      </button>
      {open && (
        <div className="theme-options">
          {(["dark", "light", "contrast"] as Theme[]).map((option) => (
            <button
              key={option}
              onClick={() => {
                changeTheme(option);
                close();
              }}
            >
              {option === "dark" ? (
                <Moon />
              ) : option === "light" ? (
                <Sun />
              ) : (
                <SunMoon />
              )}
              {option === "contrast"
                ? "High contrast"
                : `${option[0].toUpperCase()}${option.slice(1)}`}
              {theme === option && <Check />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

import { type Host, Networks, DataDisks } from "./Host";
const pages = [
  ["Lab Overview", House, ""],
  ["Virtual Machines", Server, "Compute"],
  ["Virtual Networks", Network, "Networking"],
  ["Subnets", Boxes, ""],
  ["Network interfaces", Network, ""],
  ["Disks", HardDrive, "Storage"],
  ["Images", Image, ""],
  ["Settings", Settings, ""],
] as const;
const empty: Host = {
  machines: [],
  networks: [],
  disks: [],
  volumes: [],
  nics: [],
};
function App() {
  const [shellOpen,setShellOpen]=useState(false);
  const [page, go] = useState<Page>("Lab Overview");
  const [vmEntry,setVmEntry]=useState({view:'list',revision:0});
  const [vmWorkflowBusy,setVmWorkflowBusy]=useState(false);
  const [vmWorkflowDirty,setVmWorkflowDirty]=useState(false);
  const [selectedSubnet,setSelectedSubnet]=useState('');
  const [selectedIso,setSelectedIso]=useState('');
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem("virtufold-preview-theme") as Theme) || "dark",
  );
  const [open, setOpen] = useState(false),
    [host, setHost] = useState(empty),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [pendingVMs,setPendingVMs]=useState<string[]>([]);
  function changeTheme(t: Theme) {
    localStorage.setItem("virtufold-preview-theme", t);
    setTheme(t);
    setOpen(false);
  }
  const refreshSequence=useRef(0);
  async function refresh() {
    const sequence=++refreshSequence.current;
    try {
      const response = await apiFetch("/api/host/inventory");
      if (!response.headers.get("content-type")?.includes("application/json"))
        throw Error("Start the VirtuFold service with npm start.");
      const data = await response.json();
      if (!response.ok || !data.machines || data.capabilities?.schemaVersion!==1 || !data.capabilities?.operations)
        throw Error(data.error || "Host inventory unavailable");
      if(sequence===refreshSequence.current){setHost(data);setError("");}
    } catch (e) {
      if(sequence===refreshSequence.current)setError(String(e));
    }
  }
  React.useEffect(() => {
    void refresh();
    if(page!=="Lab Overview")return;
    const timer=setInterval(()=>void refresh(),10000);return()=>clearInterval(timer);
  }, [page]);
  async function run(action: string, data: object) {
    const vm=action.startsWith("vms/")?action.split("/")[1]:null;
    if(vm){if(pendingVMs.includes(vm))return;setPendingVMs(previous=>[...previous,vm]);}
    else {if(busy)return;setBusy(true);}
    try {
      const { token } = await apiFetch("/api/session").then((r) => r.json());
      const r = await apiFetch(
        "/api/" + (action.startsWith("vms/") ? action : "host/" + action),
        {
          method: "POST",
          headers: {
            "X-VirtuFold-Token": token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(data),
        },
      );
      const result=await r.json();
      if (!r.ok) throw Error(result.error);
      await refresh();
      return result;
    } catch (e) {
      setError(String(e));
    } finally {
      if(vm)setPendingVMs(previous=>previous.filter(id=>id!==vm));
      else setBusy(false);
    }
  }
  const capabilities=host.capabilities;
  const overview = page === "Lab Overview",
    vmPage = page === "Virtual Machines";
  function canLeaveVM() {return !vmWorkflowBusy&&(!vmWorkflowDirty||confirm('Discard this unsaved import setup? No VM has been imported.'));}
  function navigate(destination:Page) {if(canLeaveVM())go(destination);}
  function openVM(view='list') { if(!canLeaveVM())return; setSelectedIso('');setVmEntry(previous=>({view,revision:previous.revision+1}));go('Virtual Machines'); }
  const machines = host.machines;
  const volumes = host.volumes.filter(
    (v) => v.name.toLowerCase().endsWith(".iso") === (page === "Images"),
  );
  return (
    <div className={"app theme-" + theme}>
      <a className="skip-link" href="#workspace">Skip to workspace</a>
      <aside className="sidebar">
        <div className="brand">
          <b className="brand-mark">
            <Boxes />
          </b>
          <span>
            <strong>VirtuFold</strong>
            <small>VIRTUALIZATION MANAGER</small>
          </span>
        </div>
        <div className="host-scope">
          <Server />
          <span>
            <b>Local workstation</b>
            <small>{capabilities?.label||"Checking host…"}</small>
          </span>
        </div>
        <nav aria-label="Resource navigation">
          {pages.filter(([name])=>name!=="Network interfaces"||capabilities?.operations.host.includes("nic")).map(([name, Icon, group]) => (
            <React.Fragment key={name}>
              {group && <div className="nav-heading">{group}</div>}
              <button
                className={"nav-item " + (page === name ? "active" : "")}
                aria-current={page === name ? "page" : undefined}
                disabled={vmWorkflowBusy}
                onClick={() => {if(name==='Subnets')setSelectedSubnet('');if(name==='Virtual Machines'){openVM();return;}navigate(name);}}
              >
                <Icon />
                <span>{name}</span>
              </button>
            </React.Fragment>
          ))}
        </nav>
        <div className="sidebar-footer"><Server size={16} aria-hidden="true"/><span>Local resource management<small>Your workstation · Your resources</small></span></div>
      </aside>
      <main className="main-shell">
        <header className="topbar">
          <nav className="breadcrumbs" aria-label="Workspace breadcrumb"><button disabled={vmWorkflowBusy} onClick={()=>navigate('Lab Overview')}>Local workstation</button><ChevronRight size={14} aria-hidden="true"/><span aria-current="page">{page}</span></nav>
          <div className="top-actions">
            <button className="icon-button terminal-trigger" id="open-cloud-shell" aria-label="Open terminal" title="Open terminal" aria-controls="local-terminal" aria-expanded={shellOpen} onClick={()=>setShellOpen(true)}><SquareTerminal size={18} aria-hidden="true"/></button>
            <button className="secondary-button" onClick={refresh}>
              <RefreshCw size={14} aria-hidden="true"/> Refresh host
            </button>
            <ThemeMenu
              theme={theme}
              open={open}
              setOpen={setOpen}
              changeTheme={changeTheme}
            />
          </div>
        </header>
        <section className="content" id="workspace" tabIndex={-1}>
          {vmWorkflowBusy&&<p className="portal-notice">Import in progress on this host. Keep VirtuFold open until it finishes.</p>}
          {error && <p className="portal-notice error-notice" role="alert">{error}</p>}
          <fieldset className="live">
            {overview && (
              <>
                <div className="page-heading">
                  <div>
                    <span className="eyebrow">WORKSPACE OVERVIEW</span><h1>Lab overview</h1>
                    <p>Create, connect and manage resources on your workstation.</p>
                  </div>
                  <div className="page-actions"><button className="secondary-button" disabled={!capabilities?.operations.vm.includes('import')} onClick={()=>openVM('import')}><Upload size={16} aria-hidden="true"/>Import a VM</button><button className="primary" disabled={!capabilities?.operations.vm.includes('create')} onClick={()=>openVM('create')}><Plus aria-hidden="true"/>Create a VM</button></div>
                </div>
                <div className="portal-metrics" aria-label="Workspace resource summary">
                  {([
                    ['Virtual machines',host.machines.length,Server,'Virtual Machines'],
                    ['Running VMs',host.machines.filter(m=>m.state==='running').length,Monitor,'Virtual Machines'],
                    ['Virtual networks',host.vnets?.length??host.networks.length,Network,'Virtual Networks'],
                    ['Attached disks',host.disks.filter(d=>d.kind==='disk').length,HardDrive,'Disks'],
                  ] as const).map(([label,count,Icon,destination])=><button className="metric-card" key={label} onClick={()=>destination==='Virtual Machines'?openVM():go(destination)}><span><span className="metric-icon"><Icon size={18} aria-hidden="true"/></span>{label}<ArrowUpRight size={15} aria-hidden="true"/></span><strong>{capabilities?count:'—'}</strong><small>{capabilities?'View resources':'Waiting for host inventory'}</small></button>)}
                </div>
                <HostCapacity capacity={host.capacity} refresh={refresh}/>
                <section className="lab-overview dashboard-grid">

                  <section className="dashboard-card" aria-labelledby="topology-title">
                    <header className="dashboard-card-header"><span className="dashboard-icon"><Network size={20} aria-hidden="true"/></span><div><h2 id="topology-title">Network topology</h2><p>How your virtual machines connect</p></div></header>
                    {host.machines.some(m=>m.networks.length===0)&&<div className="branch"><b>Disconnected VMs</b><p>{host.machines.filter(m=>m.networks.length===0).map(m=>m.name+" ("+m.state+")").join(" · ")}</p></div>}
                    {host.networks.map((n) => (
                      <div className="branch" key={n.id}>
                        <b>
                          <Network size={17} /> {n.label||n.name}
                        </b>{" "}
                        · {n.mode} {n.ranges.map((r) => r.cidr).join(", ")}
                        {n.nic&&<p>Connection: {n.nic}</p>}
                        <p>
                          {networkConnections(host,n.name)}
                        </p>
                      </div>
                    ))}
                  </section>
                  <section className="lab-summary dashboard-card" aria-labelledby="host-summary-title">
                    <header className="dashboard-card-header"><span className="dashboard-icon"><Boxes size={20} aria-hidden="true"/></span><div><h2 id="host-summary-title">Host summary</h2><p>Resources on this workstation</p></div></header>
                    {pages.filter(([name])=>['Virtual Machines','Virtual Networks','Subnets','Disks','Images'].includes(name)).map(([p, Icon], i) => (
                      <button
                        key={p}
                        className="summary-row"
                        onClick={() => p==='Virtual Machines'?openVM():go(p)}
                      >
                        <Icon />
                        {p}
                        <strong>
                          {
                            [
                              host.machines.length,
                              host.vnets?.length ?? host.networks.length,
                              host.subnets?.length ?? host.networks.flatMap((n) => n.ranges).length,
                              host.disks.filter((d) => d.kind === "disk")
                                .length,
                              host.volumes.filter((v) =>
                                v.name.endsWith(".iso"),
                              ).length,
                            ][i]
                          }
                        </strong>
                      </button>
                    ))}
                  </section>
                </section>
              </>
            )}
            {vmPage && capabilities && (
              <PersistentVMs key={vmEntry.revision} initialView={vmEntry.view} workflowBusy={setVmWorkflowBusy} workflowDirty={setVmWorkflowDirty} capabilities={capabilities} accelerators={host.accelerators} firmware={host.firmware} isoExample={host.isoExample} rdpClient={host.rdpClient} guestRequirements={host.guestRequirements} nativeTpm={host.nativeTpm} selectedIso={selectedIso} hostMachines={host.machines} images={host.volumes.filter(v=>v.name.toLowerCase().endsWith('.iso')).map(v=>({file:v.file,name:v.name+' (host volume / VM private copy)'}))}
                refresh={refresh}
                networks={capabilities.networkSelection==="mode" ? (host.networkModes??[]).map(mode=>({id:mode,name:host.networks.find(n=>n.id===mode)?.label||mode})) : host.networks
                  .filter(n=>n.active).map(n=>({id:n.id,name:n.name+" · "+n.mode}))}
              />
            )}
            {overview && (
              <>
                <h2>
                  Virtual machines ·{" "}
                  {host.machines.filter((m) => m.state === "running").length}{" "}
                  running
                </h2>
                <div className="resource-table-wrap">
                  <table className="resource-table">
                    <thead>
                      <tr>
                        {[
                          "VM name",
                          "State",
                          "vCPU",
                          "RAM (MiB)",
                          "Network",
                          "Action",
                        ].map((k) => (
                          <th key={k}>{k}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {machines.map((m) => (
                        <tr key={m.id} onDoubleClick={() => {if(m.state==="running" && capabilities?.operations.vm.includes("console")) void run("vms/"+m.id+"/console",{});}}>
                          <td><button className="resource-link" onClick={()=>openVM(m.id)}>{m.name}</button></td>
                          <td>
                            <span className={"state-badge " + m.state}>
                              {m.state}
                            </span>
                          </td>
                          <td>{m.cpu}</td>
                          <td>{m.ram}</td>
                          <td>{m.networks.map(id=>host.networks.find(n=>n.id===id)?.label||id).join(", ")}</td>
                          <td>
                            {m.state==="running" && capabilities?.operations.vm.includes("console") && <button disabled={pendingVMs.includes(m.id)} onClick={()=>void run("vms/"+m.id+"/console",{})}>Open desktop</button>}
                            {["running", "shut off"].includes(m.state) && (
                              <button
                                disabled={pendingVMs.includes(m.id) || !capabilities?.operations.vm.includes(m.state==="running"?"shutdown":"start")}
                                onClick={() => {
                                  const action =
                                    m.state === "running"
                                      ? "shutdown"
                                      : "start";
                                  if (confirm(action + " " + m.name + "?"))
                                    void run("vms/" + m.id + "/" + action, {});
                                }}
                              >
                                {m.state === "running"
                                  ? "Request shutdown"
                                  : "Start"}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!host.machines.length&&<div className="portal-empty"><Server size={30} aria-hidden="true"/><h3>{capabilities?"Your workspace starts here":"Loading your workspace"}</h3><p>{capabilities?"Create a new VM or import a disk from another virtualization environment.":"Waiting for inventory from the local host."}</p></div>}
              </>
            )}

            {vmPage&&capabilities?.operations.temporaryVM.includes('POST')&&<details><summary>Temporary VMs</summary><TemporaryVMs/></details>}
            {(page === "Virtual Networks" || page === "Subnets") && (
              capabilities?.operations.host.includes("subnet") ? <fieldset className="live" disabled={busy}><Networks key={page} initialView={page==='Subnets'?(selectedSubnet||undefined):undefined} onOpenSubnet={id=>{setSelectedSubnet(id);go('Subnets');}} host={host} run={run} refresh={refresh} subnets={page === "Subnets"} /></fieldset> : <DirectNetworks host={host} run={run} busy={busy} />
            )}
            {page === "Virtual Networks" && capabilities?.operations.resource.includes("POST") && <HostResources kind="network" />}
            {page==='Network interfaces'&&<NetworkInterfaces host={host} run={run} busy={busy}/>}
            {(page === "Disks" || page === "Images") && (
              <>
                {page==='Images'&&<h1>{page}</h1>}
                {page==='Images'&&<><IsoChooser value={selectedIso} change={setSelectedIso} example={host.isoExample} images={volumes} downloads={false}/><button disabled={!selectedIso} onClick={()=>go('Virtual Machines')}>Use for new VM</button></>}
                {page==='Images'&&<OsLibrary useIso={file=>{setSelectedIso(file);go('Virtual Machines');}}/>}
                {page === "Disks" && capabilities?.operations.host.includes("disk") && <fieldset className="live" disabled={busy}><DataDisks host={host} run={run} refresh={refresh} /></fieldset>}
                {page==='Images'&&<><h2>{capabilities?.storageLabel||"Storage"}</h2>
                <div className="resource-table-wrap">
                  <table className="resource-table">
                    <thead>
                      <tr>
                        <th>Volume</th>
                        <th>Size (GiB)</th>
                        <th>Attached to</th>
                      </tr>
                    </thead>
                    <tbody>
                      {volumes.map((v) => (
                        <tr key={v.file}>
                          <td>{v.name}</td>
                          <td>{(v.size / 2 ** 30).toFixed(2)}</td>
                          <td>
                            {host.disks
                              .filter((d) => d.file === v.file)
                              .map((d) => d.vm)
                              .join(", ") || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <h2>Guest attachments</h2>
                {host.disks
                  .filter(
                    (d) => d.kind === (page === "Images" ? "cdrom" : "disk"),
                  )
                  .map((d) => (
                    <p key={d.vm + d.target}>
                      <b>
                        {d.vm} · {d.target}
                      </b>{" "}
                      {d.file}
                    </p>
                  ))}</>}
              </>
            )}
            {page === "Disks" && capabilities?.operations.resource.includes("POST") && <HostResources kind="disk" />}
            {page === "Settings" && (
              <section className="settings-panel">
                <HostCapacity capacity={host.capacity} edit refresh={refresh}/>
                <h1>Appearance</h1>
                <div className="theme-picker">
                  {(["dark", "light", "contrast"] as const).map((t) => (
                    <button
                      key={t}
                      aria-pressed={theme === t}
                      onClick={() => changeTheme(t)}
                    >
                      {t === "contrast" ? "High contrast" : t}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </fieldset>
        </section>
      </main>
      {shellOpen&&<CloudShell automatedGuests={Boolean(capabilities?.operations.vm.includes("create-cloud"))} backend={capabilities?.label??'Local host'} close={()=>setShellOpen(false)} refresh={refresh}/>}
    </div>
  );
}
const viewer=location.pathname.match(/^\/console\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/);
createRoot(document.getElementById("root")!).render(viewer?<ConsoleViewer id={viewer[1]}/>:<App/>);
