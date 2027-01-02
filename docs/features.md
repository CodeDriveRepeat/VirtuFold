# Current features

VirtuFold provides a cloud-style workflow for VMs on your computer: create or import, configure, run and connect, protect and recover, then automate. Networks, storage, OS installers and host capacity are resources supporting those VMs. See the [workflow guide](user/vm-workflow.md).

Guest applications you install yourself remain yours to manage.

This page describes the source tree. Downloaded installers may predate these features; consult the [release notes](../RELEASES.md).

## Virtual machines

Create a VM from an ISO and start installation immediately, or save it before starting. Open its console during firmware boot, installation and login. Start, shut down, restart or remove managed VMs from their VM page.

Change supported CPU, memory, display, storage controller, boot order, disks, optical media and network settings while the VM is shut down. Removing a VM deletes its owned disks, snapshots, firmware and TPM state; independent data disks and the original ISO remain.

## Import and snapshots

Import a copy of a standalone VDI, VHD/VHDX, self-contained VMDK, QCOW2 or raw disk. Restricted OVF 1 definitions support one BIOS VM with one local IDE/SATA disk; general OVA appliances are not supported. Supported BIOS `.vbox` definitions also supply CPU, memory and controller settings. Keep the source VM shut down throughout the copy. See the [supported source formats and preparation](user/en.md#10-import-choose-the-source).

Create, restore and delete snapshots of powered-off managed VMs. Direct-QEMU snapshots capture VM-owned disks, settings, firmware and TPM state together; detach independent disks and NIC resources first. Libvirt snapshots require one managed BIOS disk without TPM/NVRAM. Restoring replaces the VM’s current state and discards later changes. Keep separate backups. See the [snapshot guide](user/en.md#17-create-a-snapshot).

## Networks and storage

Create virtual networks and subnets and connect VM network interfaces to them. Shared NAT subnets provide outbound access. Isolated direct-QEMU subnets use static guest addresses. Routing between subnets and compatible Windows TAP bridges require host configuration.

Manage access VLANs under **Virtual Networks → VLANs**. Direct QEMU uses separate host-local switches without physical uplinks or DHCP; Linux LAN access VLANs require libvirt 11 or newer and an eligible prepared VLAN-filtering bridge. VLAN membership alone does not establish connectivity or effective isolation. See the [illustrated VLAN and LAN guide](user/vlans.md).

Create independent data disks and attach them to stopped VMs. Detaching preserves the disk. Deleting an unattached independent disk permanently removes it.

## VM viewing

Use the browser console or available native viewer. Share a private console link through an authenticated SSH tunnel to the host. Links expire after 15 minutes and can be revoked. Guest RDP is optional and requires Remote Desktop enabled inside the guest.

## OS installers

Find and download stable Ubuntu LTS, Linux Mint, Fedora and FreeBSD installers, or choose an existing ISO. Use a completed download when creating a VM.

## Terminal and OpenTofu

Open the local terminal from the portal header to run commands under your desktop account. Current source builds bundle OpenTofu 1.13.13+virtufold.1, the VirtuFold provider 0.5.0 and persistent sample workspaces for networks and VMs.

The two-VM Ubuntu lab uses direct QEMU to set up guest accounts, static lab networking and services, then checks SSH and HTTP readiness. New workspaces pin the latest supported Ubuntu LTS image. The ISO sample supports manual installation with direct QEMU or libvirt. See the [sample instructions](user/examples/README.md).

## Host capacity

View CPU, memory and storage budgets on **VM overview → Host capacity**. Configure **Settings → Minimum host reserve** to leave headroom for the host. VirtuFold checks resources before allocation and startup. See the [host reserve guide](user/host-reserve.md).

## Platforms

| Computer | Available behavior |
| --- | --- |
| Windows x64 | Direct QEMU, WHPX acceleration where available or selected software emulation, UEFI, Secure Boot, persistent virtual TPM and the supported Windows 11 profile. Optional installer setup for remote host access. |
| Linux x64 | Existing libvirt VMs through the regular launcher. **VirtuFold (QEMU)** provides direct hardware, network and storage workflows, UEFI, persistent software TPM and browser viewing. |
| Intel Mac | Direct x86-64 QEMU, HVF acceleration where available or selected software emulation, UEFI, software TPM and browser viewing. |
| Apple Silicon Mac | x86-64 guests through software emulation, UEFI, software TPM and browser viewing. Software emulation takes longer than hardware acceleration. |

Windows 11 creation requires the supported Windows x64 runtime and settings. Configure host SSH access separately on Linux and macOS. The app shows available options and missing prerequisites.

## Verified offline backup and managed application rollback

Create independent backups of supported stopped managed VMs, verify their contents and restore their original identity without overwriting existing resources. New Windows/Linux packages support explicit local update bundles, retained application versions and health-checked rollback. See [scope, instructions and limitations](user/backup-and-updates.md).

## Guided VM operations

Use **Settings → Host and VM readiness** to inspect prerequisites and VM network configuration. On direct QEMU, **Automated Ubuntu VM** discovers and pins an official Ubuntu LTS image, reviews its definition and verifies authenticated SSH and cloud-init readiness.

Supported stopped BIOS guests can be cloned after guest identity generalization or have their system disk enlarged up to 512 GiB. Clones receive fresh VM/NIC identities and start disconnected. Disk growth does not resize the guest filesystem. These controls exclude TPM/UEFI and additional or independent devices.

Schedule verified offline VM backups with retention while the manager is open. Running or unresolved guests wait for a later attempt. Export a stopped system disk as verified QCOW2/raw without overwriting existing files; retain full backups for configuration and firmware/TPM recovery. Console text entry sends keystrokes without clipboard synchronization.

See [VM operations and limits](user/vm-operations.md). Native platform and final-package qualification remains separate from source and fixture tests.

### Managed OpenTofu lifecycle

The sidebar’s OpenTofu automation workspace supports saved-plan change previews, reviewed apply, teardown previews, convergence checks and retained operation history. New sample readiness and deployment gates run during apply so offline guests do not block cleanup. See [OpenTofu automation](user/opentofu.md) for scope, recovery and migration.

The 0.3.9-beta.1 source tag includes provider 0.5.0, which manages direct-QEMU independent data disks, NICs and attachments through OpenTofu, with a separate power resource for ordered startup/teardown. Device changes require a stopped VM. See [the device workflow](user/opentofu.md#independent-devices-and-ordered-power-provider-050) and the [single-host parity program](engineering/single-host-parity.md) for remaining gaps; the complete capability target remains open.
