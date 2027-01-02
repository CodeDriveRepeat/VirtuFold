# VirtuFold releases

[Download installers](https://github.com/CodeDriveRepeat/VirtuFold/releases) · [User guides](docs/user/README.md)

Close VirtuFold before updating and keep backups of important guests. Current installers are unsigned; macOS packages are not notarized.

## 0.3.9-beta.1 — VirtuFold desktop emblem

The workspace, browser tab and platform launchers use the new overlapping-monitor emblem. The illustrated workflow guides show the updated header in light mode. This beta also includes host-local VLAN management and the illustrated networking guide. Close the manager and back up important guests before updating. Windows installers are unsigned and macOS packages are unnotarized.

[Download this beta](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.9-beta.1) · [Release-tagged guides](https://github.com/CodeDriveRepeat/VirtuFold/tree/v0.3.9-beta.1/docs/user)

The release source also includes these VM workflows developed since the earlier beta:

- Independent verified backups and original-identity restore for supported stopped VMs; offline schedules and retention while the manager is open.
- Restricted stopped-BIOS cloning and system-disk growth, plus verified QCOW2/raw system-disk export. UEFI/TPM, extra-device and cloud-init cloning remain unsupported.
- Managed OpenTofu saved-plan previews, apply/teardown and provider 0.5.0 independent disks/NICs, attachments, readiness and ordered power on direct QEMU.
- Guided Ubuntu provisioning and host/network readiness diagnostics.
- Access VLANs on host-local direct-QEMU switches; prepared Linux LAN VLANs require libvirt 11 or newer and an eligible VLAN-filtering bridge.

See [VM operations](docs/user/vm-operations.md), [automation](docs/user/opentofu.md) and [VLANs](docs/user/vlans.md) for backend and host prerequisites. These source capabilities do not close the [native and final-package stable qualification gates](docs/release/stable-readiness.md). Online screenshots may be refreshed after the release; use its bundled guide ZIP for the original illustrations.

## 0.3.8-beta.3+installers.1 — Intel Mac installer

[Download this release](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.8-beta.3%2Binstallers.1).

- Adds an Intel Mac installer alongside Windows x64, Linux x64 and Apple Silicon packages.
- Keeps application version **0.3.8-beta.3**.
- Includes illustrated guides, runnable examples and download checksums.

## 0.3.8-beta.3 — automated labs and host reserves

- Updated dashboard and guided VM import from supported VDI, VHD/VHDX and VMDK disks.
- Powered-off snapshots with create, restore and delete controls.
- Local terminal with bundled OpenTofu **1.13.13+virtufold.1**, VirtuFold provider **0.3.0** and runnable VM/network configurations.
- A two-VM Ubuntu lab that sets up guest accounts, static networking and services, then checks SSH and HTTP readiness. New workspaces pin the latest supported Ubuntu LTS image; existing workspaces retain their OS version.
- **Lab Overview → Host capacity** shows remaining CPU, memory and storage budgets. **Settings → Minimum host reserve** defaults to **2048 MiB RAM, 0 logical CPUs and 5 GiB disk**.
- Capacity checks account for sparse disk growth and import copies. The two-VM sample checks the complete lab budget before creating its network.
- Updated illustrated guides in English, French, Spanish, Italian and German.

Automatic guest setup uses direct QEMU. Use the ISO installation workflow with libvirt. See the [automated lab instructions](docs/user/examples/README.md#fully-automated-two-vm-lab) and [host reserve guide](docs/user/host-reserve.md).

## 0.3.8-beta.2 — bundled OpenTofu (unreleased)

- Bundled OpenTofu with updated dependencies and license notices.
- Automatic Ubuntu LTS image selection and persistent image pins for new lab workspaces.
- Ubuntu LTS choices in the manual ISO catalog and updated guides.

## 0.3.8-beta.1 — automated labs (unreleased)

- Automatic Ubuntu image setup, cloud-init configuration and VM power control through the OpenTofu provider.
- Two-VM sample with static networking, HTTP services and SSH readiness checks.
- Graceful guest shutdown when removing a cloud-image lab.

## 0.3.7-beta.2 — local terminal refinement

- Terminal icon with an accessible **Open terminal** label, tooltip and keyboard focus styling.
- Clearer local terminal wording and refreshed screenshots.
- Provider 0.1.1 with updated network dependencies.

For an existing provider 0.1.0 workspace, update the required version to `0.1.1` and run `tofu init -upgrade`. Retain its configuration, state and lock file. This version requires OpenTofu installed on the host.

## 0.3.7-beta.1 — OpenTofu preview

- Local host terminal with persistent workspaces and sample selection.
- VirtuFold provider 0.1.0 for stopped BIOS VMs, virtual networks and NAT or isolated subnets.
- OpenTofu plan, apply and state workflows with VM replacement protection.
- Runnable samples and illustrated terminal instructions in five languages.

This version requires OpenTofu installed on the host. VM definitions start stopped; complete OS installation through the console. The terminal runs under your desktop account and has access to host files and programs.

## 0.3.6-beta.2 — illustrated guides

- Updated guides in five languages covering VM import and snapshot creation, restore and deletion.
- Refreshed workflow screenshots showing the portal with example resources.

## 0.3.6-beta.1 — dashboard, import and snapshots

- Dashboard overview cards, resource pages and command bars for VM management.
- Guided VM disk import with a final review and safeguards for unsaved input.
- Powered-off snapshots with clear operation feedback.
- Responsive dark, light and high-contrast themes.

## 0.3.5-beta.3 — Linux console controls

- **Wake display** and **Reconnect console** in Linux browser consoles.
- Accurate tablet input for new libvirt VMs. Existing owned VMs can use **Connect → Update console input (requires shutdown)**.
- Absolute-position pointer support in **VirtuFold (QEMU)**.
- Updated illustrated instructions in five languages.

This release provides a Linux x64 `.deb` installer.

## 0.3.5-beta.2 — Windows console controls

- **Wake display** for a blank guest monitor and **Reconnect console** after a restart or display change.
- Absolute-position pointers for accurate mouse clicks in browser and native consoles.
- Simplified documentation and updated guides in five languages.

This release provides a Windows x64 installer. Windows 11 uses the supported Windows runtime with Secure Boot and TPM 2.0 storage support.

## 0.3.5-beta.1 — VM management

- Resource pages and a step-by-step VM creation wizard.
- OS installation directly after VM creation.
- Browser consoles and private remote viewing links through SSH.
- Persistent hardware settings, disks, network interfaces, virtual networks and subnets.
- A separate **VirtuFold (QEMU)** launcher alongside Linux libvirt support.
- Persistent virtual TPM support for Linux/macOS direct-QEMU guests.
- Windows 11 with the supported Windows x64 Secure Boot and TPM configuration.
- Illustrated guides in five languages.

This release provides Windows x64, Linux x64 and Apple Silicon installers. Configure host SSH access separately on Linux and macOS.

## 0.3.4-beta.1

[Earlier release](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.4-beta.1).
