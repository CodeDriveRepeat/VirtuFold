import {apiFetch} from "./local";
import { useEffect, useState } from "react";

type Machine = {
  id: string;
  name: string;
  state: string;
  media: boolean;
  disk: string;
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

  async function run(action = "", data = {}) {
    setBusy(true);
    setError("");
    try {
      if (action) {
        const { token } = await apiFetch("/api/session").then((r) => r.json());
        const response = await apiFetch(
          endpoint + (action === "create" ? "" : action),
          {
            method: "POST",
            headers: {
              "X-Veyra-Token": token,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(data),
          },
        );
        if (!response.ok) throw Error((await response.json()).error);
      }
      const response = await apiFetch(endpoint);
      if (!response.headers.get("content-type")?.includes("application/json"))
        throw Error("Launch the local Veyra service with npm start.");
      const rows = await response.json();
      if (!response.ok) throw Error(rows.error);
      setMachines(rows);
      if (action) refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void run();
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
      {busy && <span role="status">Updating host…</span>}
      {error && <p role="alert">{error}</p>}
      {machines.map((vm) => {
        const off = vm.state === "shut off";
        const button = (action: string, label: string) => (
          <button
            disabled={busy}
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
