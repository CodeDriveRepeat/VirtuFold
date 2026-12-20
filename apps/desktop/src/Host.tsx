import { useState } from "react";

export type Host = {
  direct?: boolean;
  networkModes?: string[];
  machines: {
    id: string;
    name: string;
    managed: boolean;
    cpu: number;
    ram: number;
    state: string;
    networks: string[];
  }[];
  disks: { vm: string; target: string; kind: string; file: string }[];
  volumes: { name: string; file: string; managed: boolean; size: number }[];
  networks: {
    id: string;
    name: string;
    active: boolean;
    managed: boolean;
    mode: string;
    nic: string;
    ranges: { cidr: string; gateway: string; dhcp: string }[];
  }[];
  nics: string[];
};
export type Run = (action: string, data: object) => Promise<void>;
export function Networks({
  host,
  run,
  subnets,
}: {
  host: Host;
  run: Run;
  subnets: boolean;
}) {
  const [mode, setMode] = useState("internal");
  return (
    <>
      <h1>{subnets ? "Network address ranges" : "Virtual networks"}</h1>
      <p>
        Each new network has one private IPv4 subnet. Independent subnet creation is not available yet. The first address is the
        host gateway. DHCP assigns the remaining usable addresses.
      </p>
      <section className="host-resources">
        <h2>Create a virtual network</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              "network",
              Object.fromEntries(new FormData(e.currentTarget)),
            );
          }}
        >
          <label>
            Network name
            <input name="name" placeholder="lab-net" required />
          </label>
          <label>
            Subnet (CIDR)
            <input name="cidr" placeholder="192.168.180.0/24" required />
          </label>
          <label>
            Network mode
            <select
              name="mode"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            >
              <option value="internal">Internal · guests and host only</option>
              <option value="nat">Internet · NAT</option>
            </select>
          </label>
          {mode === "nat" && (
            <label>
              Outbound NIC
              <select name="nic">
                <option value="">Host routing table</option>
                {host.nics.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          <button className="primary">Create network</button>
        </form>
        <p>
          {mode === "internal"
            ? "Guests can reach peers and host services. Libvirt does not forward traffic outside this network."
            : "Guests share the host connection. Selecting a NIC restricts forwarding to that interface."}
        </p>
      </section>
      <div className="resource-table-wrap">
        <table className="resource-table">
          <thead>
            <tr>
              {[
                "Network",
                "Mode",
                "Subnet",
                "Gateway",
                "DHCP range",
                "State",
                "",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {host.networks.map((n) => (
              <tr
                key={n.id}
                data-testid={n.managed ? "managed-network" : undefined}
              >
                <td>{n.name}</td>
                <td>
                  {n.mode} {n.nic}
                </td>
                {(["cidr", "gateway", "dhcp"] as const).map((k) => (
                  <td key={k}>{n.ranges.map((r) => r[k]).join(", ") || "—"}</td>
                ))}
                <td>{n.active ? "Active" : "Inactive"}</td>
                <td>
                  {n.managed && (
                    <button
                      onClick={() =>
                        confirm("Remove network " + n.name + "?") &&
                        run("remove-network", { id: n.id })
                      }
                    >
                      Remove network
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function DataDisks({ host, run }: { host: Host; run: Run }) {
  const stopped = host.machines.filter(
    (m) => m.managed && m.state === "shut off",
  );
  return (
    <section className="host-resources">
      <h2>Persistent data disks</h2>
      <p>
        Create sparse QCOW2 storage and attach it to a stopped Veyra VM. Data
        disks survive removal of the VM.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run("disk", {
            size: Number(new FormData(e.currentTarget).get("size")),
          });
        }}
      >
        <label>
          Capacity (GiB)
          <input
            name="size"
            type="number"
            min={1}
            max={512}
            required
            defaultValue={8}
          />
        </label>
        <button className="primary">Create data disk</button>
      </form>
      {host.volumes
        .filter((v) => v.managed)
        .map(({ name, file }) => {
          const vm = host.disks.find((d) => d.file === file)?.vm;
          const owner = stopped.find((m) => m.name === vm);
          return (
            <article key={name} data-testid="managed-disk">
              <b>{name}</b>
              {vm ? (
                <p>
                  {vm}{" "}
                  <button
                    disabled={!owner}
                    onClick={() =>
                      confirm("Detach disk from " + vm + "?") &&
                      run("detach", { name, id: owner?.id })
                    }
                  >
                    Detach disk
                  </button>
                </p>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run("attach", {
                      name,
                      id: new FormData(e.currentTarget).get("id"),
                    });
                  }}
                >
                  <label>
                    Target VM
                    <select required name="id">
                      <option value="">Choose stopped VM</option>
                      {stopped.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button disabled={!stopped.length}>Attach disk</button>
                  <button
                    type="button"
                    onClick={() =>
                      confirm("Permanently delete " + name + "?") &&
                      run("remove-disk", { name })
                    }
                  >
                    Delete disk
                  </button>
                </form>
              )}
            </article>
          );
        })}
    </section>
  );
}
