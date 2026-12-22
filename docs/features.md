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
