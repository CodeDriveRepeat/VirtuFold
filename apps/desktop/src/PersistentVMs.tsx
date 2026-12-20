import {apiFetch} from "./local";
import { useEffect, useRef, useState } from "react";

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
  direct, networks,
  refresh,
}: {
  direct?:boolean; networks: string[];
  refresh: () => void;
}) {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const active = useRef<AbortController | null>(null);
  const [notice, setNotice] = useState("");

  async function run(action = "", data = {}) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const signal = controller.signal;
    setBusy(true);
    setError("");
    setNotice("");
    const getRows = async (): Promise<Machine[]> => {
      const response = await apiFetch(endpoint, {signal});
      if (!response.headers.get("content-type")?.includes("application/json"))
        throw Error("Launch the local Veyra service with npm start.");
      const rows = await response.json();
      if (!response.ok) throw Error(rows.error);
      if (!Array.isArray(rows)) throw Error("Invalid VM inventory. Refresh VMs to retry.");
      if (!signal.aborted) setMachines(rows);
      return rows;
    };
    try {
      if (action) {
        const session = await apiFetch("/api/session", {signal});
        const {token, error: sessionError} = await session.json();
        if (!session.ok) throw Error(sessionError || "Could not open local session");
        const response = await apiFetch(endpoint + (action === "create" ? "" : action), {
          method: "POST", signal,
          headers: {"X-Veyra-Token": token, "Content-Type": "application/json"},
          body: JSON.stringify(data),
        });
        if (!response.ok) throw Error((await response.json()).error);
      }
      let rows = await getRows();
      const [, id, operation] = action.split("/");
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
      if (operation === "reboot") setNotice("Reboot request accepted. Running state does not confirm guest boot completion; check its console.");
      else setNotice("");
      if (action && !signal.aborted) refresh();
    } catch (e) {
      if (!signal.aborted) {setError(String(e)); setNotice("");}
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  useEffect(() => {
    void run();
    return () => {active.current?.abort();};
  }, []);
  return (
    <section className="host-resources persistent">
      <h2>Install from ISO</h2>
      <p>
        {direct?'QEMU x86-64 · software emulation. VMs use your VMs/Veyra folder. Each running VM opens its own window.':'Linux KVM · BIOS · VirtIO network. The system disk and a copy of your installer stay in the default storage pool.'}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const f = new FormData(event.currentTarget);
          void run("create", {
            name: f.get("name"),
            network: f.get("network"),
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
        <label>
          Virtual network
          <select name="network" defaultValue="default" required>
            {networks.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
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
        {!direct && <label>
          Serial port (optional)
          <input
            type="number"
            name="port"
            min="1024"
            max="65535"
            placeholder="Local TCP listener"
          />
        </label>}
        <button className="primary" disabled={busy}>
          Create persistent VM
        </button>
      </form>
      <p>
        Start the VM and open its console to install Linux. Shut down after
        installation to eject the ISO.
      </p>
      <button disabled={busy} onClick={() => run()}>
        Refresh VMs
      </button>
      {busy && <span role="status">{notice || "Updating host…"}</span>}
      {!busy && notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {machines.map((vm) => {
        const off = vm.state === "shut off";
        const unsafe = Boolean(vm.error) || !["running", "shut off"].includes(vm.state);
        const button = (action: string, label: string) => (
          <button
            disabled={busy || unsafe || Boolean(error)}
            onClick={() => {
              if(direct && action==="reboot" && !confirm("Reset this VM immediately? Unsaved work will be lost."))return;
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
            {vm.recoverableRemoval && <button disabled={busy} onClick={() => {if (window.confirm("Resume permanent removal of " + vm.name + " and its owned files?")) void run("/" + vm.id + "/remove");}}>Resume removal</button>}
            {off ? (
              button("start", "Start VM")
            ) : (
              <>
                {!direct && button("console", "Open console")}
                {button("reboot", "Reboot VM")}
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
