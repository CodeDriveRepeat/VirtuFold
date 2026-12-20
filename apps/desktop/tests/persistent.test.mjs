import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

test("ISO provisioning rolls back its volumes after failed definition and preserves foreign storage", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "veyra-iso-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  process.env.XDG_STATE_HOME = dir;
  const { persistentVMs, validate } =
    await import("../scripts/persistent-vms.mjs");
  const iso = path.join(dir, "install.iso");
  const config = { name: "lab-01", iso, cpu: 2, ram: 2048, size: 16 };
  for (const invalid of [
    { name: "a</name>" },
    { size: -1 },
    { port: 65536 },
    { cpu: 0 },
    { iso: "../bad.iso" },
  ])
    assert.throws(() => validate({ ...config, ...invalid }));
  await writeFile(iso, "invalid");
  await assert.rejects(
    persistentVMs("create", null, config, () => assert.fail()),
    /ISO 9660/,
  );
  const data = Buffer.alloc(33000);
  data.write("CD001", 32769);
  await writeFile(iso, data);
  const volumes = new Set(["foreign.qcow2"]);
  async function vir(cmd, arg, extra) {
    if (cmd === "net-list") return "default";
    if (cmd === "vol-create-as") volumes.add(extra);
    if (cmd === "vol-path") return "/pool/" + arg;
    if (cmd === "vol-delete") volumes.delete(arg);
    if (cmd === "define") throw Error("definition rejected");
    return "";
  }
  await assert.rejects(
    persistentVMs("create", null, config, vir),
    /definition rejected/,
  );
  assert.deepEqual([...volumes], ["foreign.qcow2"]);
  assert.deepEqual(await readdir(path.join(dir, "veyra/machines")), []);
});
