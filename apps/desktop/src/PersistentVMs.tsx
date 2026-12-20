import {apiFetch} from "./local";
import { useEffect, useRef, useState } from "react";
import type {Capabilities} from "./Host";

type Machine = {
  id: string;
  name: string;
  state: string;
  media: boolean;
  disk: string;
  error?: string;
  recoverableRemoval?: boolean;
};
const endpoint = "/api/persistent-vms";

export function PersistentVMs({
  capabilities, networks, accelerators = [],
  refresh,
}: {
  capabilities:Capabilities; networks: {id:string;name:string}[];
  accelerators?: {id:string;available:boolean;reason:string}[];
  refresh: () => void;
}) {
  const [accelerator, setAccelerator] = useState("");
  const acceleratorAllowed = accelerators.some(a=>a.id===accelerator && a.available);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [pending, setPending] = useState<string[]>([]);
  const creating = pending.includes("create");
  const [error, setError] = useState("");

  const active = useRef(new Map<string,AbortController>());
  const reads = useRef(0);
  const [notices, setNotices] = useState<Record<string,string>>({});

  async function run(action = "", data = {}) {
    const [, id, operation] = action.split("/");
    const key=id||action||"refresh";
    if(active.current.has(key))return;
    const controller = new AbortController();
    active.current.set(key,controller);
    const signal = controller.signal;
    setPending(previous=>[...previous,key]);
    const setNotice=(message:string)=>setNotices(previous=>({...previous,[key]:message}));
    setError("");
    setNotice("");
    const getRows = async (): Promise<Machine[]> => {
      const read=++reads.current;
      const response = await apiFetch(endpoint, {signal});
      if (!response.headers.get("content-type")?.includes("application/json"))
        throw Error("Launch the local VirtuFold service with npm start.");
      const rows = await response.json();
      if (!response.ok) throw Error(rows.error);
      if (!Array.isArray(rows)) throw Error("Invalid VM inventory. Refresh VMs to retry.");
      if (!signal.aborted && read===reads.current) setMachines(rows);
      return rows;
    };
    try {
      if (action) {
        const session = await apiFetch("/api/session", {signal});
        const {token, error: sessionError} = await session.json();
        if (!session.ok) throw Error(sessionError || "Could not open local session");
        const response = await apiFetch(endpoint + (action === "create" ? "" : action), {
          method: "POST", signal,
          headers: {"X-VirtuFold-Token": token, "Content-Type": "application/json"},
          body: JSON.stringify(data),
        });
        if (!response.ok) throw Error((await response.json()).error);
      }
      let rows = await getRows();
      const target = operation === "start" ? "running" : operation === "shutdown" ? "shut off" : null;
      if (target) {
        for (let attempt = 0; attempt < 15; attempt++) {
          const vm = rows.find(row => row.id === id);
          if (!vm) throw Error("VM disappeared from inventory. Refresh VMs and check the host.");
          if (vm.error || !["running", "shut off", "starting", "shutdown", "shutting down"].includes(vm.state))
            throw Error(vm.error || "VM state is unknown. Refresh VMs and check the host before acting.");
          if (vm.state === target) break;
          if (attempt === 14) throw Error("The guest has not reached the requested state. Refresh VMs to check progress; do not assume it stopped.");
          setNotice("Waiting for guest state…");
          await new Promise<void>((resolve, reject) => {
            const cancel = () => {clearTimeout(timer); reject(new DOMException("Cancelled", "AbortError"));};
            const timer = setTimeout(() => {signal.removeEventListener("abort", cancel); resolve();}, 1000);
            signal.addEventListener("abort", cancel, {once:true});
            if (signal.aborted) cancel();
          });
          rows = await getRows();
        }
      }
      if (operation === "reboot") setNotice((capabilities.reboot==="hard-reset"?"Reset":"Reboot")+" request accepted. Running state does not confirm guest boot completion; check its console.");
      else setNotice("");
      if (action && !signal.aborted) refresh();
    } catch (e) {
      if (!signal.aborted) {setError(String(e)); setNotice("");}
    } finally {
      active.current.delete(key);
      if (!signal.aborted) setPending(previous=>previous.filter(item=>item!==key));
    }
  }

  useEffect(() => {
    void run();
    return () => {for(const controller of active.current.values())controller.abort();};
  }, []);
  return (
    <section className="host-resources persistent">
      <h2>Install from ISO</h2>
      <p>
        {capabilities.description}
      </p>
      <p>Only Linux BIOS installs are available. Windows 11 guest creation stays disabled until its firmware, Secure Boot and TPM workflow is qualified.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const f = new FormData(event.currentTarget);
          if (capabilities.acceleratorSelection && !acceleratorAllowed) {setError("Choose an available accelerator. No fallback is selected automatically.");return;}
          void run("create", {
            ...(capabilities.acceleratorSelection ? {accelerator} : {}),
            guestProfile:f.get("guestProfile"),
            name: f.get("name"),
            ...(capabilities.networkSelection==="id"?{networkId:f.get("network")}:{network:f.get("network")}),
            iso: f.get("iso"),
            cpu: Number(f.get("cpu")),
            ram: Number(f.get("ram")),
            size: Number(f.get("size")),
            port: f.get("port") ? Number(f.get("port")) : null,
          });
        }}
      >
        <label>
          VM name
          <input
            name="name"
            required
            pattern="[a-zA-Z][a-zA-Z0-9_\-]{0,62}"
            placeholder="linux-lab"
          />
        </label>
        <label>
          Installer ISO
          <input
            name="iso"
            required
            placeholder="/home/user/Downloads/linux.iso"
          />
        </label>
        <label>Guest profile<select name="guestProfile" aria-label="Guest profile" defaultValue="linux-bios">
          {capabilities.guestProfiles.map(profile=><option key={profile} value={profile}>Linux · BIOS</option>)}
          <option value="windows11" disabled>Windows 11 · firmware and TPM not qualified</option>
        </select></label>
        <label>
          Virtual network
          <select name="network" defaultValue="" required>
            <option value="">Choose connectivity explicitly</option>
            {networks.map((n) => (
              <option key={n.id} value={n.id}>{n.name}</option>
            ))}
          </select>
        </label>
        {capabilities.acceleratorSelection && <><label>Accelerator<select name="accelerator" aria-label="Accelerator" required value={accelerator} onChange={e=>setAccelerator(e.target.value)}><option value="">Choose explicitly</option>{accelerators.map(a=><option value={a.id} key={a.id} disabled={!a.available}>{a.id}{a.available?'':' · unavailable'}</option>)}</select></label><div>{accelerators.map(a=><p key={a.id}>{a.id}: {a.reason}</p>)}<p>Unavailable or unknown accelerators block creation. Software emulation must be selected explicitly; VirtuFold does not silently fall back.</p></div></>}
        <label>
          Virtual CPUs
          <input
            type="number"
            name="cpu"
            min="1"
            max="16"
            defaultValue="2"
            required
          />
        </label>
        <label>
          Memory (MiB)
          <input
            type="number"
            name="ram"
            min="512"
            max="32768"
            defaultValue="2048"
            required
          />
        </label>
        <label>
          System disk (GiB)
          <input
            type="number"
            name="size"
            min="1"
            max="512"
            defaultValue="16"
            required
          />
        </label>
        {capabilities.serialPort && <label>
          Serial port (optional)
          <input
            type="number"
            name="port"
            min="1024"
            max="65535"
            placeholder="Local TCP listener"
          />
        </label>}
        <button className="primary" disabled={creating || !capabilities.operations.vm.includes("create") || (capabilities.acceleratorSelection && !acceleratorAllowed)}>
          Create persistent VM
        </button>
      </form>
      <p>
        Start the VM and open its console to install Linux. Shut down after
        installation to eject the ISO.
      </p>
      <button disabled={pending.includes("refresh")} onClick={() => run()}>
        Refresh VMs
      </button>
      {creating && <p role="status">Importing ISO… Other VMs remain available.</p>}
      {Object.entries(notices).map(([key,notice])=>notice&&<p key={key} role="status">{notice}</p>)}
      {error && <p role="alert">{error}</p>}
      {machines.map((vm) => {
        const off = vm.state === "shut off";
        const unsafe = Boolean(vm.error) || !["running", "shut off"].includes(vm.state);
        const button = (action: string, label: string) => (
          <button
            disabled={pending.includes(vm.id) || unsafe || !capabilities.operations.vm.includes(action)}
            onClick={() => {
              if(capabilities.reboot==="hard-reset" && action==="reboot" && !confirm("Reset this VM immediately? Unsaved work will be lost."))return;
              if (
                action === "remove" &&
                !window.confirm(
                  "Permanently delete " +
                    vm.name +
                    ", its system disk and the installer copy?",
                )
              )
                return;
              void run("/" + vm.id + "/" + action);
            }}
          >
            {label}
          </button>
        );
        return (
          <article key={vm.id} data-testid="persistent-vm">
            <b>{vm.name}</b>
            <span>
              {vm.state} · {vm.media ? "ISO mounted" : "ISO ejected"}
            </span>
            {unsafe && <p role="alert">{vm.error || `State: ${vm.state}.`} Lifecycle and removal controls are disabled. Refresh VMs; if the state remains unknown, check the host process and service logs before taking action.</p>}
            {vm.recoverableRemoval && <button disabled={pending.includes(vm.id) || !capabilities.operations.vm.includes("remove")} onClick={() => {if (window.confirm("Resume permanent removal of " + vm.name + " and its owned files?")) void run("/" + vm.id + "/remove");}}>Resume removal</button>}
            {off ? (
              button("start", "Start VM")
            ) : (
              <>
                {capabilities.operations.vm.includes("console") && button("console", "Open console")}
                {button("reboot", capabilities.reboot==="hard-reset"?"Reset VM":"Reboot VM")}
                {button("shutdown", "Shut down")}
              </>
            )}
            {off && vm.media && button("eject", "Eject ISO")}
            {off && button("remove", "Remove VM")}
          </article>
        );
      })}
    </section>
  );
}
