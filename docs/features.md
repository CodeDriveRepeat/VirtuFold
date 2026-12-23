# Current features

## Virtual machines

Create a VM from an ISO and start installation immediately, or save it before starting. Open its console during firmware boot, installation and login without guest networking. Start, shut down, restart or remove managed VMs from their VM page.

CPU, memory, display, storage controller, boot order, disks, optical media and multiple network interfaces can be changed where supported. Hardware edits require shutdown. Removing a VM deletes its owned disks, firmware and TPM state; independent data disks and the original ISO remain.

## Networks and storage

Create virtual networks and subnets and connect VM NICs to them. Shared NAT subnets provide outbound access. Isolated direct-QEMU subnets need static guest addresses. Subnets are not automatically routed to each other. Prepared Windows TAP bridges require an existing compatible host bridge.

Create independent data disks and attach them to stopped VMs. Detaching preserves the disk. Deleting an unattached independent disk permanently removes it.

## VM viewing

Use the browser console or available native viewer. Share a private console link through an authenticated SSH tunnel to the host. Links expire after 15 minutes and can be revoked. Guest RDP is optional and requires Remote Desktop enabled inside the guest.

## OS installers

Find and download available stable Ubuntu, Linux Mint, Fedora and FreeBSD installers, or choose an existing ISO. Use a completed download when creating a VM. Original ISOs remain unchanged.

## Platforms

| Computer | Available behavior |
| --- | --- |
| Windows x64 | Direct QEMU, available WHPX acceleration or explicitly selected software emulation, UEFI, Secure Boot, persistent virtual TPM and the supported Windows 11 profile. Optional installer setup for remote host access. |
| Linux x64 | Existing libvirt VMs through the regular launcher. **VirtuFold (QEMU)** provides direct hardware/network/storage workflows, UEFI, persistent software TPM and browser viewing. |
| Intel Mac | Direct x86-64 QEMU, available HVF acceleration or explicitly selected software emulation, UEFI, software TPM and browser viewing. |
| Apple Silicon Mac | x86-64 guests through slower software emulation, UEFI, software TPM and browser viewing. |

Windows 11 creation is currently available only with its supported Windows x64 runtime and settings. Download a platform only when its installer is listed in the release assets. Host SSH access on Linux and macOS is configured separately. The app shows available options and missing prerequisites.

## Import and snapshots (0.3.6 test candidates)

Virtual Machines → Import copies VirtualBox .vbox/VDI, Hyper-V VHD/VHDX and
self-contained VMware VMDK disks. Keep the source fully shut down. This first
increment supports a single disk, with explicit BIOS/UEFI and controller choices;
.vbox definitions currently require BIOS and a standalone VDI. Source checkpoints,
TPM state and full Hyper-V/VMware configuration files are not migrated.

Managed VMs have a Snapshots page for powered-off create, restore and delete.
Direct snapshots include all VM-owned files, firmware and TPM state; independent
disks/NIC resources must be detached first. Libvirt snapshots currently require
one owned BIOS disk without TPM/NVRAM. Restore replaces current VM state; keep
separate backups. See [scope, licensing and validation](research/import-snapshots/implementation.md).

See the illustrated [import](user/en.md#10-import-choose-the-source) and [snapshot](user/en.md#17-create-a-snapshot) workflows, also available in French, Spanish, Italian and German from the [guide index](user/README.md).

## Cloud Shell and OpenTofu (0.3.7 preview)

The portal header opens an owner-only host terminal using the desktop account. Persistent sample workspaces use a bundled provider mirror with `virtufold_vm`, `virtufold_vnet` and `virtufold_subnet`. Definition changes require replacement; VMs are created stopped. OpenTofu is a host prerequisite. See the [executable samples, commands and limits](user/examples/README.md). Guest viewing links do not grant shell access.
