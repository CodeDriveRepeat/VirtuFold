import {
  mkdir,
  open,
  readFile,
  readdir,
  writeFile,
  unlink,
} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { spawn,execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const registry = path.join(
  process.env.XDG_STATE_HOME || path.join(homedir(), ".local/state"),
  "veyra",
  "machines",
);
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const encode = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll("'", "&apos;");
const lines = (s) => s.split("\n").filter(Boolean);
export function validate(config) {
  const { name, iso, cpu, ram, size, port } = config;
  if (!/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(name) || typeof name !== "string")
    throw Error(
      "Use a VM name starting with a letter, followed by letters, digits, underscores or hyphens.",
    );
  if (typeof iso !== "string" || !path.isAbsolute(iso) || !/\.iso$/i.test(iso))
    throw Error("Enter the absolute path to an ISO file.");
  for (const [value, min, max, label] of [
    [cpu, 1, 16, "CPUs"],
    [ram, 512, 32768, "Memory"],
    [size, 1, 512, "Disk"],
    [port ?? 1024, 1024, 65535, "Serial port"],
  ]) {
    if (!Number.isInteger(value) || value < min || value > max)
      throw Error(label + " outside allowed range");
  }
}

async function create(config, vir) {
  validate(config);
  const { name, iso, cpu, ram, size, port } = config;
  const file = await open(iso, "r");
  let bytes;
  try {
    const info = await file.stat();
    const signature = Buffer.alloc(5);
    await file.read(signature, 0, 5, 32769);
    if (!info.isFile() || signature.toString() !== "CD001")
      throw Error("Expected an ISO 9660 installer image.");
    bytes = info.size;
  } finally {
    await file.close();
  }
  if (lines(await vir("list", "--all", "--name")).includes(name))
    throw Error("A VM already uses this name.");
  const network = config.network ?? "default";
  if (!lines(await vir("net-list", "--name")).includes(network))
    throw Error("Choose an active network.");
  const id = randomUUID();
  const manifest = path.join(registry, id + ".json");
  const definition = path.join(registry, id + ".xml");
  const created = [];
  async function volume(ext, capacity, format) {
    const vol = "veyra-" + id + ext;
    await vir(
      "vol-create-as",
      "default",
      vol,
      capacity,
      "--format",
      format,
      "--allocation",
      "0",
    );
    created.push(vol);
    return vir("vol-path", vol, "--pool", "default");
  }
  try {
    const disk = await volume(".qcow2", size + "GiB", "qcow2");
    const media = await volume(".iso", String(bytes), "raw");
    await vir("vol-upload", created[1], iso, "--pool", "default");
    const serial = port
      ? `<serial type='tcp'><source mode='connect' host='127.0.0.1' service='${port}'/><protocol type='raw'/></serial>`
      : "<serial type='pty'/>";
    const xml = `<domain type='kvm'>
      <name>${name}</name><uuid>${id}</uuid>
      <memory unit='MiB'>${ram}</memory><vcpu>${cpu}</vcpu>
      <os><type arch='x86_64' machine='q35'>hvm</type><boot dev='hd'/><boot dev='cdrom'/><bootmenu enable='yes' timeout='2000'/></os>
      <features><acpi/><apic/></features><cpu mode='host-passthrough'/>
      <devices>
        <disk type='file' device='disk'><driver name='qemu' type='qcow2'/><source file='${encode(disk)}'/><target dev='vda' bus='virtio'/></disk>
        <disk type='file' device='cdrom'><driver name='qemu' type='raw'/><source file='${encode(media)}'/><target dev='sda' bus='sata'/><readonly/></disk>
        <interface type='network'><source network='${encode(network)}'/><model type='virtio'/></interface>
        <graphics type='spice' autoport='yes' listen='127.0.0.1'/><video><model type='vga'/></video>
        ${serial}
      </devices></domain>`;
    const row = { id, name, disk, iso: media };
    await writeFile(definition, xml, { flag: "wx" });
    await writeFile(manifest, JSON.stringify(row), { flag: "wx" });
    await vir("define", definition, "--validate");
    return row;
  } catch (error) {
    if (lines(await vir("list", "--all", "--uuid")).includes(id)) throw error;
    for (const vol of created.reverse())
      await vir("vol-delete", vol, "--pool", "default");
    await unlink(manifest).catch(() => {});
    throw error;
  } finally {
    await unlink(definition).catch(() => {});
  }
}

export async function persistentVMs(action, id, data, vir) {
  await mkdir(registry, { recursive: true, mode: 0o700 });
  if (action === "create") return create(data, vir);
  async function inspect(key) {
    if (!uuid.test(key)) throw Error("Invalid VM ID");
    const row = JSON.parse(
      await readFile(path.join(registry, key + ".json"), "utf8"),
    );
    if (row.id !== key || (await vir("domname", key)) !== row.name)
      throw Error("VM identity changed");
    const devices = await vir("domblklist", key, "--inactive");
    return {
      ...row,
      state: await vir("domstate", key),
      media: devices.includes(row.iso),
    };
  }
  if (action === "list") {
    const files = (await readdir(registry)).filter((f) => f.endsWith(".json"));
    return Promise.all(files.map((f) => inspect(f.slice(0, -5))));
  }
  const row = await inspect(id);
  if (action === "console") {
    const viewer = spawn(
      "/usr/bin/virt-viewer",
      ["--connect", "qemu:///system", id],
      { stdio: "ignore", detached: true },
    );
    await new Promise((resolve, reject) =>
      viewer.once("error", reject).once("spawn", resolve),
    );
    viewer.unref();
  } else if (["start", "shutdown", "reboot"].includes(action)) {
    await vir(action, id);
  } else {
    if (row.state !== "shut off") throw Error("Shut down the VM first.");
    if (action === "eject")
      await vir("change-media", id, "sda", "--eject", "--config");
    else if (action === "remove") {
      const volumes = ["veyra-" + id + ".qcow2", "veyra-" + id + ".iso"];
      for (const [i, file] of [row.disk, row.iso].entries()) {
        if ((await vir("vol-path", volumes[i], "--pool", "default")) !== file)
          throw Error("Storage identity changed");
      }
      await promisify(execFile)("/usr/bin/python3", [
        fileURLToPath(new URL("./host.py", import.meta.url)), "storage-check",
        JSON.stringify({paths:[row.disk,row.iso],owner:id})
      ],{timeout:30000});
      await vir("undefine", id);
      for (const vol of volumes)
        await vir("vol-delete", vol, "--pool", "default");
      await unlink(path.join(registry, id + ".json"));
    } else throw Error("Unsupported action");
  }
  return { accepted: true };
}
