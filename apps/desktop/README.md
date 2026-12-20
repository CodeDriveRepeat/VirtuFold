# Veyra local virtualization manager

The browser service controls real Linux system libvirt resources. An ordinary
desktop account needs access to qemu:///system, a running default directory pool,
KVM and an active network. Install qemu-system-x86, qemu-utils, libvirt-daemon-system,
libvirt-clients, python3-libvirt, iproute2, virt-viewer, xdg-utils and Node 22.
Run npm ci, npm run build and npm start from this folder.

Virtual Machines supports persistent x86 BIOS installs from a local ISO.
Choose CPU, memory, disk size and a network, create the machine, start it
and open its console. Shut down to eject the media. Remove VM deletes the
system disk and installer copy. The original ISO and separate data disks stay.
Only use Veyra to manage its disks. Do not use them as backing images elsewhere.

Virtual Networks creates internal or NAT networks with DHCP. Internal guests
share a private network with the host. NAT uses host routing and can be limited
to the outbound NIC. Disks creates separate QCOW2 data volumes for stopped VMs.
Images shows ISO volumes and CD attachments. The optional Tauri and Slint
experiments are separate from this service.

## Local browser service and icon launch

Run `npm run build`, then `npm start` from this directory. The service opens
http://127.0.0.1:1422 and runs as your ordinary user. Linux requires `virsh`
and permission to access `qemu:///system`. In Virtual Machines, refresh host
inventory to see actual domains. Start and graceful shutdown request confirmation;
shutdown completion depends on the guest.

Run `npm run install-launcher` to create the per-user launcher. Linux uses an
application-menu desktop entry; Windows uses a Desktop `.cmd` launcher; macOS uses
a Desktop `.command` launcher. These development launchers require Node and this
checkout to remain installed at their current paths. Native packaged installers
and Windows/macOS VM control are not implemented or qualified.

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

UI validation: created an isolated network and disk through the browser, verified
network XML had no forward/IP configuration and `qemu-img check` passed, then
removed both through the browser. The original four host networks remained and
the temporary disk directory was absent. Authorization and unknown-resource
removal rejection checks passed. Guest traffic and guest disk I/O were not tested.

### Automated tests

Use Node 22 (`nvm use` in this directory); Playwright requires Node 20 or newer.
Run `npm install`, then `npx playwright install chromium --only-shell` once.
`npm run test:unit` runs resource and HTTP boundary tests using Node's test runner.
`npm run test:e2e` starts an isolated Vite server on port 1433 and runs Chromium
Playwright tests. Every browser API request is intercepted by fixtures: these
checks never start VMs or create/delete actual host networks or disks. `npm test`
runs both suites. Real-host evidence above comes from the separate manual UI run.

Temporary Linux VM creation is now available in Virtual Machines. Supply absolute
kernel/initrd paths, select an owned temporary network and disk, then create and
start the VM. The optional serial port is for a localhost collector; blank uses
PTY serial. The fixed temporary profile uses 1 vCPU and 256 MiB. Removal force-stops
and undefines only the owned VM. This is not an ISO installer or persistent VM
library; remove all temporary resources before restarting the service.

The manual live Playwright test is `python3 tests/live-ui.py` from this directory,
with the built local service on port 1440 (`VEYRA_PORT=1440 npm start`). It uses
host-specific kernel paths recorded in `test-evidence/README.md`, creates real
resources through browser controls, verifies guest ping/disk I/O, and removes them.
Do not run it as part of ordinary mocked tests or against unrelated resources.

### Licensing

Project-owned code uses [Apache-2.0](../../LICENSE). Third-party terms are retained separately. `npm run build` writes full frontend notices, exact npm dependency metadata and the project LICENSE/NOTICE into `dist`; all three packaging scripts require those files. QEMU, native libraries, firmware, Node and OS dependencies require their own audit. See the [licensing review and distribution blockers](../../docs/research/v0.2/licensing-review-2026-12-20.md). The name remains a private codename pending clearance.
