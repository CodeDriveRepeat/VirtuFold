# VirtuFold local virtualization manager

The browser service controls real Linux system libvirt resources. An ordinary
desktop account needs access to qemu:///system, a running default directory pool,
KVM and an active network. Install qemu-system-x86, qemu-utils, libvirt-daemon-system,
libvirt-clients, python3-libvirt, iproute2, virt-viewer, xdg-utils and Node 22.
Run `nvm use` (Node 22.24.0), `npm ci`, `npm run build` and `npm start` from this folder.

Virtual Machines supports persistent x86 BIOS installs from a local ISO.
Choose CPU, memory, disk size and a network, create the machine, start it
and open its console. Shut down to eject the media. Remove VM deletes the
system disk and installer copy. The original ISO and separate data disks stay.
Only use VirtuFold to manage its disks. Do not use them as backing images elsewhere.

ISO imports leave other VMs available for power operations. Actions on one VM
serialize with its attachment, eject and removal operations; network and storage
changes remain serialized with provisioning. The wizard requires an explicit
connectivity choice and uses active network UUIDs on Linux. CLI callers must
pass `networkId` or an explicit legacy `network` name; no network is chosen by default.

Inventory includes the backend's schema-versioned `capabilities`, which the UI
uses to expose supported operations. Mutation responses add an `outcome` while
retaining existing result and error fields. Only Linux BIOS guest installs are
supported; the Windows 11 profile remains unavailable pending firmware and TPM
qualification. See [the architecture decision](../../docs/research/v0.2/browser-service-decision.md).

Virtual Networks creates logical VNets with private address space. Subnets creates
separate internal or NAT libvirt networks beneath each VNet, with DHCP and
overlap checks. Internal guests share a network with the host. NAT uses host
routing and can be limited to the outbound NIC. No inter-subnet routing is
configured automatically. Subnet removal checks attachments and records intent
so interrupted removal can resume. Disks creates separate QCOW2 data volumes for stopped VMs.
Images shows ISO volumes and CD attachments. The HTML simulator, disconnected
Tauri shell and Slint blank-machine experiment are retired. Their old entry points
show a retirement error or notice. Use this service for VM management.

## Local browser service and icon launch

Run `npm run build`, then `npm start` from this directory. `npm run dev` also
builds and starts this real service; it does not start a frontend-only preview. The service opens
http://127.0.0.1:1422 and runs as your ordinary user. Linux requires `virsh`
and permission to access `qemu:///system`. In Virtual Machines, refresh host
inventory to see actual domains. Start and graceful shutdown request confirmation;
shutdown completion depends on the guest.

Run `npm run install-launcher` to create the per-user launcher. Linux uses an
application-menu desktop entry; Windows uses a Desktop `.cmd` launcher; macOS uses
a Desktop `.command` launcher. These development launchers require Node and this
checkout to remain installed at their current paths. Native Windows/macOS guest
workflows remain unqualified.

The Windows/macOS direct-QEMU backend keeps a separate supervisor for each
running guest. Restarting the manager reconnects to that supervisor and queries
QMP for current status. Unresolved ownership stays Unknown and blocks destructive
actions; stale locks are not cleared automatically. New direct guests require
explicit accelerator selection after initialization succeeds: WHPX on Windows
x64, HVF on Intel macOS, or explicitly selected TCG software emulation. These are
CPU accelerators; GPU acceleration and ARM guests are outside this prototype.

Login startup is opt-in: `npm run install-launcher -- --autostart`.
Disable it with `npm run install-launcher -- --disable-autostart`.
This starts the browser service at user login, not before login. Do not run it
as root. Only one service can occupy port 1422; subsequent launches currently
report a port conflict. Launchers on Windows and macOS require platform testing.

### Temporary real network and storage workspace

Virtual Networks and Disks now include real temporary-resource controls for Linux.
Networks are transient isolated L2 bridges without IP, DHCP, or forwarding. Disks
are unattached 64 MiB QCOW2 files in private temporary directories. Removal is
restricted to resources created by the current service process and refuses known
libvirt VM references. Remove resources before restarting the service: ownership
is currently held in memory. These controls do not implement persistent network
management, subnet DHCP, disk attachment, resizing, or snapshots.

Earlier temporary-workspace observation (historical scope): created an isolated network and disk through the browser, verified
network XML had no forward/IP configuration and `qemu-img check` passed, then
removed both through the browser. The original four host networks remained and
the temporary disk directory was absent. Authorization and unknown-resource
removal rejection checks passed. Guest traffic and guest disk I/O were not tested.

### Automated tests

Use Node 22.24.0 (`nvm use` in this directory).
Run `npm ci`, then `npx playwright install chromium --only-shell` once.
`npm run test:unit` runs resource and HTTP boundary tests using Node's test runner.
`npm run test:e2e` starts an isolated Vite server on port 1433 and runs Chromium
Playwright tests. Workflow browser tests intercept API requests; accessibility regressions inspect the frontend. These checks do not qualify native guest execution or create/delete host resources.
The supervisor test launches a synthetic guest in a temporary directory and
reconnects from separate manager processes. Run `/usr/bin/python3 tests/host_checks.py`
and `/usr/bin/python3 -m unittest discover -s tests -p '*_test.py'` for network,
storage and subnet recovery checks. `npm test`
runs both suites. Real-host evidence comes from the separate opt-in acceptance runs; see the current qualification report.

Temporary Linux VM creation is now available in Virtual Machines. Supply absolute
kernel/initrd paths, select an owned temporary network and disk, then create and
start the VM. The optional serial port is for a localhost collector; blank uses
PTY serial. The fixed temporary profile uses 1 vCPU and 256 MiB. Removal force-stops
and undefines only the owned VM. This is not an ISO installer or persistent VM
library; remove all temporary resources before restarting the service.

The legacy maintainer-only Playwright fixture is `python3 tests/live-ui.py` from this directory,
with the built local service on port 1440 (`VIRTUFOLD_PORT=1440 npm start`). It uses
host-specific kernel paths recorded in `test-evidence/README.md`, creates real
resources through browser controls, verifies guest ping/disk I/O, and removes them.
Its host-specific private evidence paths are not a portable setup guide. Prefer
the opt-in acceptance procedure below. Do not run it as part of ordinary mocked
tests or against unrelated resources.

### Opt-in real-host acceptance

After reviewing the script, run `sh tests/prepare-alpine-iso.sh`, then
`npm run test:live` as the ordinary desktop user. This starts a separate service
on port 1441 with private test state and performs actual libvirt operations. It
creates a uniquely named NAT subnet, VM and disks, installs the hash-verified
Alpine ISO, boots from disk, tests guest writes, restarts the manager, reboots and
shuts down the guest, then removes its exact owned resources. Existing host
resources stay outside its cleanup scope. It requires available KVM/libvirt,
Chromium, xorriso, guest internet access and enough space for a 2 GiB sparse
system disk plus a 1 GiB sparse data disk. It is not part of `npm test`.

Results and serial/API logs go to ignored `test-evidence/live-runtime-*` files.
A failed cleanup keeps its private state path in the result for identity-based
recovery; do not delete resources by a name prefix or sweep the host inventory.

### Licensing

Project-owned code uses [Apache-2.0](../../LICENSE). Third-party terms are retained separately. `npm run build` writes full frontend notices, exact npm dependency metadata and the project LICENSE/NOTICE into `dist`; all three packaging scripts require those files. QEMU, native libraries, firmware, Node and OS dependencies require their own audit. See the [licensing review and distribution blockers](../../docs/research/v0.2/licensing-review-2026-12-20.md). VirtuFold passed a preliminary exact-name screen; comprehensive trademark clearance remains open.

### Current documentation and release state

[Current status and evidence](../../docs/README.md) distinguish the implemented Node service from historical Rust/Tauri proposals. [User manuals](../../docs/user/README.md) are available in English, French, Spanish, Italian and German; UI labels remain English. Source candidate 0.3.3-beta.1 uses VirtuFold. Historical Veyra version 0.3.1-beta.1 is a private unpublished draft, with NO-GO for qualified public promotion. This release rebuild includes the current five manuals and screenshots; previous immutable installer assets remain unchanged. Maintainers review these instructions whenever scripts, capabilities, ownership or package/release state changes.

See [branding and pre-release identifiers](../../docs/branding.md) before using old development state.
