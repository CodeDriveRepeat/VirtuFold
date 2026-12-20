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
  Search,
  Server,
  Settings,
  Sun,
  SunMoon,
} from "lucide-react";
import "./style.css";
import { PersistentVMs } from "./PersistentVMs";
import { TemporaryVMs } from "./TemporaryVMs";
import { HostResources } from "./HostResources";

type Theme = "dark" | "light" | "contrast";
type Page =
  | "Lab Overview"
  | "Virtual Machines"
  | "Virtual Networks"
  | "Subnets"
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
  const [page, go] = useState<Page>("Lab Overview");
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem("virtufold-preview-theme") as Theme) || "dark",
  );
  const [open, setOpen] = useState(false),
    [host, setHost] = useState(empty),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [pendingVMs,setPendingVMs]=useState<string[]>([]);
  const [query, search] = useState(""),
    [filter, setFilter] = useState("");
  function changeTheme(t: Theme) {
    localStorage.setItem("virtufold-preview-theme", t);
    setTheme(t);
    setOpen(false);
  }
  async function refresh() {
    try {
      const response = await apiFetch("/api/host/inventory");
      if (!response.headers.get("content-type")?.includes("application/json"))
        throw Error("Start the VirtuFold service with npm start.");
      const data = await response.json();
      if (!response.ok || !data.machines || data.capabilities?.schemaVersion!==1 || !data.capabilities?.operations)
        throw Error(data.error || "Host inventory unavailable");
      setHost(data);
      setError("");
    } catch (e) {
      setError(String(e));
    }
  }
  React.useEffect(() => {
    void refresh();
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
      if (!r.ok) throw Error((await r.json()).error);
      await refresh();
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
  const machines = host.machines.filter(
    (m) =>
      overview ||
      ((!filter || m.state === filter) &&
        [m.name, ...m.networks]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase())),
  );
  const volumes = host.volumes.filter(
    (v) => v.name.toLowerCase().endsWith(".iso") === (page === "Images"),
  );
  return (
    <div className={"app theme-" + theme}>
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
          {pages.map(([name, Icon, group]) => (
            <React.Fragment key={name}>
              {group && <div className="nav-heading">{group}</div>}
              <button
                className={"nav-item " + (page === name ? "active" : "")}
                aria-current={page === name ? "page" : undefined}
                onClick={() => go(name)}
              >
                <Icon />
                <span>{name}</span>
              </button>
            </React.Fragment>
          ))}
        </nav>
      </aside>
      <main className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs">
            LOCAL WORKSTATION / {page.toUpperCase()}
          </div>
          <div className="top-actions">
            <button className="secondary-button" onClick={refresh}>
              Refresh host
            </button>
            <ThemeMenu
              theme={theme}
              open={open}
              setOpen={setOpen}
              changeTheme={changeTheme}
            />
          </div>
        </header>
        <section className="content">
          {error && <p role="status">{error}</p>}
          <fieldset className="live">
            {overview && (
              <>
                <div className="page-heading">
                  <div>
                    <h1>Lab overview</h1>
                    <p>Local virtual machines and their network connections</p>
                  </div>
                  <button
                    className="primary"
                    onClick={() => go("Virtual Machines")}
                  >
                    <Plus />
                    Create a VM
                  </button>
                </div>
                <section className="lab-overview">
                  <div>
                    <h2>Network topology</h2>
                    {host.networks.map((n) => (
                      <div className="branch" key={n.id}>
                        <b>
                          <Network size={17} /> {n.name}
                        </b>{" "}
                        · {n.mode} {n.ranges.map((r) => r.cidr).join(", ")}
                        <p>
                          {host.machines
                            .filter((m) => m.networks.includes(n.name))
                            .map((m) => m.name)
                            .join(" · ") || "No attached VMs"}
                        </p>
                      </div>
                    ))}
                  </div>
                  <div className="lab-summary">
                    <h2>Host summary</h2>
                    {pages.slice(1, 6).map(([p, Icon], i) => (
                      <button
                        key={p}
                        className="summary-row"
                        onClick={() => go(p)}
                      >
                        <Icon />
                        {p}
                        <strong>
                          {
                            [
                              host.machines.length,
                              host.networks.length,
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
                  </div>
                </section>
              </>
            )}
            {vmPage && capabilities && (
              <PersistentVMs capabilities={capabilities} accelerators={host.accelerators}
                refresh={refresh}
                networks={capabilities.networkSelection==="mode" ? (host.networkModes??[]).map(mode=>({id:mode,name:mode})) : host.networks
                  .filter(n=>n.active).map(n=>({id:n.id,name:n.name+" · "+n.mode}))}
              />
            )}
            {(overview || vmPage) && (
              <>
                <h2>
                  Virtual machines ·{" "}
                  {host.machines.filter((m) => m.state === "running").length}{" "}
                  running
                </h2>
                {vmPage && (
                  <div className="resource-toolbar">
                    <label>
                      <Search />
                      <input
                        aria-label="Search machines"
                        placeholder="Find by name or network"
                        value={query}
                        onChange={(e) => search(e.target.value)}
                      />
                    </label>
                    <select
                      aria-label="Filter by state"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option value="">All states</option>
                      {[...new Set(host.machines.map((m) => m.state))].map(
                        (s) => (
                          <option key={s}>{s}</option>
                        ),
                      )}
                    </select>
                  </div>
                )}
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
                        <tr key={m.id}>
                          <td>{m.name}</td>
                          <td>
                            <span className={"state-badge " + m.state}>
                              {m.state}
                            </span>
                          </td>
                          <td>{m.cpu}</td>
                          <td>{m.ram}</td>
                          <td>{m.networks.join(", ")}</td>
                          <td>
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
              </>
            )}
            {vmPage && capabilities?.operations.temporaryVM.includes("POST") && <TemporaryVMs />}
            {(page === "Virtual Networks" || page === "Subnets") && (
              capabilities?.operations.host.includes("subnet") ? <fieldset className="live" disabled={busy}><Networks host={host} run={run} subnets={page === "Subnets"} /></fieldset> : <p>Shared networks and independent subnets are unavailable on this backend. Choose connectivity explicitly when creating a VM.</p>
            )}
            {page === "Virtual Networks" && capabilities?.operations.resource.includes("POST") && <HostResources kind="network" />}
            {(page === "Disks" || page === "Images") && (
              <>
                <h1>{page}</h1>
                {page === "Disks" && capabilities?.operations.host.includes("disk") && <fieldset className="live" disabled={busy}><DataDisks host={host} run={run} /></fieldset>}
                <h2>{capabilities?.storageLabel||"Storage"}</h2>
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
                  ))}
              </>
            )}
            {page === "Disks" && capabilities?.operations.resource.includes("POST") && <HostResources kind="disk" />}
            {page === "Settings" && (
              <section className="settings-panel">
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
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
