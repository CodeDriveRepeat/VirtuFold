import { useState } from "react";
import contracts from "../scripts/capabilities.json";
export type Capabilities = typeof contracts.libvirt;

export type Host = {
  capabilities?: Capabilities;
  direct?: boolean;
  networkModes?: string[];
  accelerators?: {id:string;available:boolean;reason:string}[];
  vnets?: {id:string;name:string;cidr:string}[];
  subnets?: {id:string;vnetId:string;name:string;cidr:string;networkId:string;networkName:string;mode:string;nic:string;active:boolean;managed:boolean;deleting?:boolean;ranges:{cidr:string;gateway:string;dhcp:string}[]}[];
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
  const allowed=host.capabilities?.operations.host??[];
  const vnets = host.vnets ?? [];
  const children = host.subnets ?? [];
  return <>
    <h1>{subnets ? "Subnets" : "Virtual networks"}</h1>
    <p>A VNet groups address space. Each subnet has its own isolated libvirt network; routes between subnets are not created automatically.</p>
    {!subnets && <section className="host-resources"><h2>Create a VNet</h2><form onSubmit={e=>{e.preventDefault();void run("vnet",Object.fromEntries(new FormData(e.currentTarget)));}}>
      <label>VNet name<input name="name" required /></label><label>VNet address space (CIDR)<input name="cidr" placeholder="10.40.0.0/16" required /></label><button disabled={!allowed.includes("vnet")}>Create VNet</button>
    </form><table className="resource-table"><thead><tr><th>VNet</th><th>Address space</th><th>Subnets</th><th>Action</th></tr></thead><tbody>{vnets.map(v=><tr key={v.id} data-testid="vnet"><td>{v.name}</td><td>{v.cidr}</td><td>{children.filter(c=>c.vnetId===v.id).length}</td><td><button disabled={!allowed.includes("remove-vnet")||children.some(c=>c.vnetId===v.id)} onClick={()=>{if(confirm(`Remove empty VNet ${v.name}?`))void run('remove-vnet',{id:v.id});}}>Remove VNet</button></td></tr>)}</tbody></table></section>}
    <section className="host-resources"><h2>Create a subnet</h2><form onSubmit={e=>{e.preventDefault();void run("subnet",Object.fromEntries(new FormData(e.currentTarget)));}}>
      <label>Parent VNet<select name="vnetId" aria-label="Parent VNet" required defaultValue=""><option value="">Choose a VNet</option>{vnets.map(v=><option key={v.id} value={v.id}>{v.name} · {v.cidr}</option>)}</select></label>
      <label>Subnet name<input name="name" required /></label><label>Subnet (CIDR)<input name="cidr" placeholder="10.40.1.0/24" required /></label>
      <label>Subnet mode<select name="mode" aria-label="Subnet mode" value={mode} onChange={e=>setMode(e.target.value)}><option value="internal">Internal · guests and host only</option><option value="nat">Internet · NAT</option></select></label>
      {mode==='nat'&&<label>Outbound NIC<select name="nic" aria-label="Outbound NIC"><option value="">Host routing table</option>{host.nics.map(n=><option key={n}>{n}</option>)}</select></label>}
      <button disabled={!allowed.includes("subnet")||!vnets.length}>Create subnet</button></form>
      {!vnets.length&&<p>Create a VNet on Virtual Networks first.</p>}
      <p>The subnet must fit inside its VNet and not overlap another network. Internal permits guest and host communication; NAT forwards through host routing or the selected NIC.</p>
    </section>
    <table className="resource-table"><thead><tr><th>Subnet</th><th>Parent VNet</th><th>Address space</th><th>VM attachment network</th><th>Mode</th><th>State</th><th>Action</th></tr></thead><tbody>{children.map(c=><tr key={c.id} data-testid="subnet"><td>{c.name}</td><td>{vnets.find(v=>v.id===c.vnetId)?.name??c.vnetId}</td><td>{c.cidr}</td><td>{c.networkName}</td><td>{c.mode} {c.nic}</td><td>{c.deleting?"Removal pending":!c.managed?"Recovery required":c.active?"Active":"Inactive"}</td><td><button disabled={!allowed.includes("remove-subnet")||(!c.managed&&!c.deleting)} onClick={()=>{if(confirm(`Remove subnet ${c.name}? Attached VMs must be detached first.`))void run('remove-subnet',{id:c.id});}}>{c.deleting?'Resume removal':'Remove subnet'}</button></td></tr>)}</tbody></table>
    <h2>Host networks</h2><p>Existing networks stay visible. VM network selection uses the network name shown here.</p><table className="resource-table"><thead><tr><th>Network</th><th>Mode</th><th>Subnet</th><th>Gateway</th><th>DHCP</th><th>State</th><th>Action</th></tr></thead><tbody>{host.networks.map(n=><tr key={n.id} data-testid={n.managed?'managed-network':undefined}><td>{n.name}</td><td>{n.mode} {n.nic}</td>{(['cidr','gateway','dhcp'] as const).map(k=><td key={k}>{n.ranges.map(r=>r[k]).join(', ')||'—'}</td>)}<td>{n.active?'Active':'Inactive'}</td><td>{n.managed&&!children.some(c=>c.networkId===n.id)&&<button disabled={!allowed.includes("remove-network")} onClick={()=>{if(confirm(`Remove network ${n.name}?`))void run('remove-network',{id:n.id});}}>Remove network</button>}</td></tr>)}</tbody></table>
  </>;
}

export function DataDisks({ host, run }: { host: Host; run: Run }) {
  const allowed=host.capabilities?.operations.host??[];
  const stopped = host.machines.filter(
    (m) => m.managed && m.state === "shut off",
  );
  return (
    <section className="host-resources">
      <h2>Persistent data disks</h2>
      <p>
        Create sparse QCOW2 storage and attach it to a stopped VirtuFold VM. Data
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
        <button className="primary" disabled={!allowed.includes("disk")}>Create data disk</button>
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
                    disabled={!owner||!allowed.includes("detach")}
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
                  <button disabled={!stopped.length||!allowed.includes("attach")}>Attach disk</button>
                  <button
                    type="button"
                    disabled={!allowed.includes("remove-disk")}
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
