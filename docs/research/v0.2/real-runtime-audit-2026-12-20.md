# Real runtime audit — 2026-12-20

The supported manager in `apps/desktop` reads real libvirt or QEMU state and
invokes real host operations. No production UI inventory is seeded with sample
VMs, and lifecycle buttons do not mutate an in-memory imitation of a guest.
Unavailable backend operations produce errors or disabled controls.

## Removed misleading entry points

- Removed the legacy HTML simulator's JavaScript and stylesheet. Its old URL now
  shows a retirement notice linking to the running real manager.
- Retired the disconnected Tauri shell. `npm run tauri` reports that it is
  retired; the Cargo binary target also exits with an explicit error.
- Retired the Slint experiment's executable target. Its old source is retained
  as historical research, but `cargo run` cannot start the empty paused QEMU
  machine that previously omitted the stored guest disks.
- `npm run dev` now builds and starts the real management service. The isolated
  mocked browser suite invokes Vite explicitly instead of redefining product
  startup. Mocked tests and fictional-data help images remain test/documentation
  fixtures, separate from product entry points and live acceptance.

The desktop launcher was also found pointing at system Node 18, which cannot
parse the current runtime imports. Node 22 is now the package minimum, `.nvmrc`
pins the tested 22.24.0, and launcher installation refuses an older runtime before
writing any files. A regression test verifies that refusal. The per-user launcher
is updated with the tested Node 22 executable; the running service is preserved.

Both retired Rust entry points compiled with `rustc` and exited with status 1.
Cargo metadata confirmed the binary targets select `src/retired.rs`. The npm
Tauri command also exited with its retirement message. Original experiment data
and disk files were not imported, modified or deleted.

## Real UI and guest acceptance

Command: `npm run test:live` after `sh tests/prepare-alpine-iso.sh`, as the ordinary
desktop user. The test launches its own real service on port 1441, uses a private
state directory and makes no intercepted API requests. The existing service on
port 1422 and existing guests remain separate.

Host: Linux x86-64, QEMU 8.2.2 (Ubuntu `1:8.2.2+ds-0ubuntu1.20`), KVM and
`qemu:///system`, Node 22.24.0. The disposable guest used 1 vCPU, 1024 MiB RAM,
a 2 GiB sparse QCOW2 system disk and a separate 1 GiB sparse data disk.

Alpine virt 3.23.8 x86-64 installer SHA-256:
`5e0879304cfbc433bcafd007f5ef88f6c717020bf739a7636b5d5598fd1b4671`.
The serial-console ISO copy SHA-256 was
`0cacf0ecb5b11887fa4d63b481acdf24c99752c58c881a9bf99ec3599ccc871c`.

The successful disposable VM was `veyra-live-1797788176888`, UUID
`992d15b4-52fb-443e-a134-48c8af4f6d88`. All these checks passed:

| Check | Actual evidence |
|---|---|
| Host inventory | API domain UUIDs matched real `virsh` inventory. |
| Network provisioning | UI created a VNet and a real NAT/DHCP libvirt subnet; network XML verified. |
| ISO provisioning | UI created an actual registered domain, system volume and private ISO copy. |
| Data disk | UI created/attached the volume; libvirt attachment verified; deletion while attached was refused. |
| Installation | Guest serial log confirmed Alpine installed onto the QCOW2 system disk. |
| Disk boot | UI ejected the ISO and the installed guest booted from its system disk. |
| Guest I/O | Guest wrote and read back a marker on its separate virtual data disk. |
| Manager restart | Guest stayed running and its Linux boot ID remained unchanged across service restart. |
| Reboot/persistence | UI rebooted the guest; the system-disk marker survived. |
| Networking | Guest pinged the subnet gateway and fetched an Alpine HTTPS index through NAT. |
| Shutdown | UI requested graceful shutdown; libvirt independently reported `shut off`. |
| Cleanup | Exact owned VM, system/ISO/data volumes, subnet and VNet were removed. Original domain/network UUID inventories were restored. |

The first attempt exposed an actual compatibility bug: `virsh vol-list` on this
host does not support `--name`. Removal now reads the standard table's volume
names and retains the existing exact-name/path/ownership/reference checks. The
regression fixture now uses real table-shaped output and rejects that unsupported
flag. The first attempt also needed its QA script to reopen Virtual Machines
after reloading the app. That test navigation was corrected.

The first test guest was stopped and preserved after the removal error. A broad
cleanup proposal was rejected by automatic approval review before execution.
Read-only inspection then identified its exact VM, attached disk and registry
IDs; narrowly scoped cleanup through normal guards succeeded. A complete rerun
passed with zero cleanup errors. No existing guest or disk was used as a test
target.

## Real internal-network acceptance

`tests/live-internal-e2e.py` ran with separate private state and two disposable
256 MiB KVM guests on a real internal libvirt network. Both guests obtained DHCP
addresses, pinged each other and wrote/read their virtual disks. Neither received
a DHCP router or default route, and network XML had no forwarding configuration.
Both guests, their files and the network were removed.

This proves the tested guest-to-guest/DHCP/disk behavior. Internal mode permits
guest/host communication; it is not a claim of hostile-guest isolation from host
services or a full cross-subnet security qualification.

## Other checks and retained evidence

The production build, 28 Node tests, 12 mocked browser tests and 7 Python checks
passed during the audit. After the removal fix, the six affected persistence and
scheduling tests passed again, followed by the successful full real-host run.

Ignored local evidence is archived under
`apps/desktop/test-evidence/runtime-audit-1797788176888` to preserve older lab
reports. The archive includes:

- `live-runtime-result.json`, `live-runtime.log`, `live-runtime-server.log` and
  `real-vm-card.png` for the successful real UI run.
- `live-runtime-first-attempt-result.json`, its serial log and
  `live-runtime-first-cleanup.json` for the initial failure and exact recovery.
- `internal-e2e-result.json`, its network XML and per-guest logs.
- `runtime-source-sha256.json`, a post-run source manifest; its SHA-256 is
  `df0c10282c177a6f75eccb2f683004e2699f0c225c068771a9ba760edb02ca93`.

The tested changes remain uncommitted source work. This audit did not replace or
restart the existing service on port 1422, build new native installer artifacts,
test Windows WHPX/macOS HVF, qualify native consoles, or complete the production
security/licensing/encrypted-metadata/firmware/TPM gates. Those capabilities must
remain explicitly unavailable or unqualified; no simulated success substitutes
for them.
