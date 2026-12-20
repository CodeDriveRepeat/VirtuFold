# VirtuFold user manual

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

**VirtuFold rebrand, 2026-12-20:** This manual describes source candidate 0.3.2-beta.1. No VirtuFold release has been published. The existing Veyra 0.3.1-beta.1 private draft and its tested artifacts retain their original names and bytes. Platform qualification remains **NO-GO for public promotion**. Internal storage and launcher identifiers now use VirtuFold/virtufold; this pre-release rename does not migrate old Veyra state. Screenshots predate the rename and retain the old branding. See the [documentation status](../README.md).

VirtuFold manages local virtual machines, networks and disks. It is for anyone who wants to run a lab or learn infrastructure skills. The Linux backend controls real QEMU/KVM resources through system libvirt; Windows and macOS beta packages use bundled QEMU directly. Read confirmations carefully: actions can change or delete real guest data.

Screenshots show the real interface with fictional documentation data. They do not show a real user's computers. Interface labels remain in English in this release.

## Install and start

Linux uses KVM with system libvirt. Windows and macOS package candidates use direct QEMU x86-64 with explicit accelerator selection. These are beta candidates pending platform verification and release signing; no published download or production qualification is implied.

For the planned Debian/Ubuntu package, once the release artifact is available:

The Linux build produces `virtufold_0.3.2~beta1_amd64.deb` (Debian Version `0.3.2~beta1`). This is a candidate filename, not an available download.

```sh
sudo apt install ./virtufold_0.3.2~beta1_amd64.deb
```

The package name describes a planned beta artifact, not a promise that it has been published or qualified on your system. Use the release's checksum and installation notes. Start **VirtuFold** from the application menu after installation.

### Windows package candidate

Run the candidate **VirtuFold-0.3.2-beta.1-Windows-x64.exe** installer when supplied by the project. It installs for your user under `%LOCALAPPDATA%\Programs\VirtuFold`, without requiring a system-wide administrator installation. Open **VirtuFold** from Start. The installer includes Node and QEMU; do not install libvirt. The optional **Open VirtuFold when I sign in** task is unchecked by default. Select it only if desired; disable the resulting startup entry later through Windows startup controls.

### macOS package candidate

Open the candidate **VirtuFold-0.3.2-beta.1-macOS-x86_64.pkg / VirtuFold-0.3.2-beta.1-macOS-arm64.pkg** appropriate to your host architecture. It installs **VirtuFold.app** in `/Applications`; launch it from Applications. Node and QEMU are included. Signing/notarization and native platform verification remain pending; do not bypass a security warning to run an untrusted build. To opt into login startup, add VirtuFold using the operating system's Login Items controls; remove that item to disable it.

### Windows/macOS workflow and limits

Open **Virtual Machines → Install from ISO**, enter a name and absolute installer path, choose CPU, memory and system-disk size, and choose **Offline** or **Internet (NAT)** under **Virtual network**. Create and start the VM. A native QEMU window opens automatically; there is no separate **Open console** action. Finish the guest installation, shut down, eject the ISO, then start from disk. Files are stored under `~/VMs/VirtuFold` (`%USERPROFILE%\VMs\VirtuFold` on Windows). Removing a stopped VM deletes its profile, system disk and private installer copy; the original ISO stays.

Choose an available **Accelerator** explicitly. The prototype probes WHPX on Windows x64 and HVF on Intel macOS; **TCG** is software emulation and may be slow, especially on an ARM Mac. Unavailable acceleration blocks creation or start; VirtuFold does not select a fallback. Native Windows/macOS workflows remain unqualified. Only the Linux BIOS guest profile is offered; Windows 11 firmware, Secure Boot and TPM support remain unqualified.

**Offline** supplies no guest network adapter. **Internet (NAT)** permits outbound access through QEMU user networking; it creates no shared network between VMs and offers no host NIC selection. Custom networks/subnets, secondary data disks and temporary workspaces below require Linux libvirt. **Reset VM** is an immediate hard reset with a confirmation because unsaved work can be lost. **Shut down** requests graceful guest poweroff.

A separate supervisor keeps each direct-QEMU guest running across manager restarts. The manager reconnects and reads current state. **Unknown** ownership blocks conflicting actions; check the host and service logs rather than removing locks. Native crash-recovery acceptance remains pending. During an ISO import, other VMs remain available for power operations.

### Source setup (Linux)

For a source checkout, install Node 22.24.0 and the Linux dependencies: `qemu-system-x86`, `qemu-utils`, `libvirt-daemon-system`, `libvirt-clients`, `python3-libvirt`, `iproute2`, `virt-viewer`, `xdg-utils` and `dnsmasq-base`. Enable hardware virtualization in firmware if needed. Your ordinary user must have permission to use `qemu:///system`; a running default directory storage pool and an active network are required. Ask your administrator to configure access if necessary. Do not run the browser service as root.

From `apps/desktop`, run `nvm use` if nvm is installed (Node 22.24.0), then:

```sh
npm ci
npm run build
npm start
```

Open [VirtuFold locally](http://127.0.0.1:1422). Keep the service running while you work. Closing the browser does not shut down running VMs. Do not expose this local service to the internet.

### Icon and optional login startup

For a source installation, run `npm run install-launcher`. Linux gets an application-menu entry; development Windows/macOS launchers are desktop command files. These source launchers are separate from the packaged Start-menu and Applications launchers described above. They depend on Node and the checkout staying at the same paths.

Enable login startup with `npm run install-launcher -- --autostart`. Disable it with `npm run install-launcher -- --disable-autostart`. For the Linux package, the equivalent command is `/opt/virtufold/node /opt/virtufold/scripts/launcher.mjs --autostart` (use `--disable-autostart` to disable). This is opt-in startup at your user login, not a boot-time server. Only one service can occupy port 1422.

## Find your resources

![Overview with fictional lab data](images/overview.png)

**Lab Overview** lists local host resources. **Refresh host** reloads their current state. **Virtual Machines** lets you search by name or network and filter by state. Existing libvirt VMs can appear alongside VirtuFold-created machines; appearance in the list does not mean VirtuFold owns all their files. Use the persistent VirtuFold controls for installation and removal.

## Create a network and subnet (Linux)

![Network form](images/networks.png)

1. Open **Virtual Networks**. Enter **VNet name** and private **VNet address space (CIDR)**, for example `192.168.180.0/24`, then select **Create VNet**. Avoid your physical LAN, VPN and other virtual ranges.
2. Open **Subnets**. Choose the **Parent VNet**, a unique **Subnet name**, and a contained **Subnet (CIDR)**.
3. Choose **Internal · guests and host only** for guest/host communication without outbound forwarding, or **Internet · NAT** for outbound access. Internal does not isolate guests from the host. NAT does not automatically publish guest services.
4. For NAT, **Host routing table** follows host routing. An **Outbound NIC** restricts forwarding to that interface; disconnecting it can break connectivity.
5. Select **Create subnet**. Check its parent, address space, attachment network and state. Use that network when creating a VM.

Each subnet owns a separate libvirt network with a host gateway and DHCP. Routes between subnets are not configured automatically. Attached VMs block removal. Remove child subnets before an empty VNet. **Resume removal** retries an interrupted removal; **Recovery required** means identity needs investigation before deletion.

## Install a persistent VM from ISO (Linux)

![VM installation form](images/vms.png)

1. Obtain a compatible Linux x86-64 installer ISO from its publisher. Verify its download. The current installer flow uses BIOS and VirtIO networking; UEFI, TPM and Windows 11 installation are not qualified here.
2. Open **Virtual Machines → Install from ISO**. Enter a unique **VM name** and the absolute local **Installer ISO** path.
3. Explicitly choose **Virtual network**; no network is selected by default. Choose CPU count, memory in MiB and system-disk capacity in GiB. Leave enough resources for the host. Leave **Serial port (optional)** blank for normal use; it is an advanced localhost collector setting.
4. Select **Create persistent VM**. VirtuFold creates a system disk and a private installer copy in the default storage pool. Your source ISO stays unchanged.
5. Select **Start VM**, then **Open console**. Complete the guest installer in the separate viewer. Choose the new virtual system disk, not a host device.
6. Shut the guest down. When the state is **shut off**, use **Eject ISO**, then **Start VM** to boot the installed disk.
7. Use **Reboot VM** or **Shut down** as needed. Graceful requests depend on guest support and may take time. Use **Refresh VMs** or **Refresh host** to check completion.

Persistent definitions and disks survive browser closure. Removing a stopped VirtuFold VM deletes its owned system disk and installer copy. It does not delete the original ISO or separate data disks. Back up important data before removal. Do not use VirtuFold-managed disks as backing files for other images or manage them concurrently in another tool.

## Create, attach and remove data disks (Linux)

![Persistent data disk controls](images/disks.png)

1. Open **Disks**. Enter **Capacity (GiB)** and select **Create data disk**. QCOW2 is sparse: virtual capacity and actual host space used differ; host storage can still fill later.
2. Shut down the target VirtuFold VM. Select it under **Target VM**, then **Attach disk**.
3. Start the guest. Find the new disk inside its disk utility. Partition, format and mount it there if required. These guest steps are not done automatically. Confirm the correct disk before formatting.
4. To detach, shut down the guest first, then choose **Detach disk**. Detaching preserves data; deleting does not.
5. Use **Delete disk** only on an unattached, unneeded owned disk. Confirm permanent deletion. Data disks survive VM removal and need separate cleanup.

**Default storage pool** and **Guest attachments** show volumes and their associations. **Images** lists ISO volumes and CD attachments. It is not an ISO download catalog. Snapshots, resize, cloning and backup/restore are not current UI workflows.

## Temporary test workspace (Linux)

Advanced temporary controls create real resources, not simulations. Temporary networks are isolated L2 bridges without DHCP or gateway. Temporary disks are 64 MiB QCOW2 images. Temporary Linux VMs boot a supplied kernel/initrd with a fixed small profile and selected owned network/disk. These controls are intended for disposable tests, not ISO installation.

Ownership is tracked for the service session. Remove temporary VMs first, then disks and networks, before restarting the service. Temporary VM removal force-stops it and deletes its definition; this is not a graceful shutdown. Do not store important data here. The persistent installation workflow above is the normal choice.

## Appearance and accessibility

![Appearance settings](images/settings.png)

Choose **Dark**, **Light** or **High contrast** from the top theme button or **Settings**. The choice is saved locally in this browser. Use Tab to move through controls and browser zoom for larger text. The manual languages do not imply translated UI or complete screen-reader qualification.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Page unavailable | Start the service; use port 1422. Check the terminal for errors. |
| Port already in use | Open the existing service or stop your previous VirtuFold process before launching another. |
| Inventory or permission error | Check system libvirt access, service state, KVM availability and default pool. Do not bypass host security. |
| VM does not start | Check memory, free storage, image compatibility and the displayed error. |
| ISO path rejected | Use an absolute readable regular file path to a genuine ISO. |
| Guest boots installer again | Shut down, eject ISO, and start again. |
| Console does not open | Install `virt-viewer`; check the host desktop session. |
| No guest internet | Check DHCP address, guest route/DNS, NAT mode and selected outbound NIC. Internal mode has no outbound forwarding. |
| Disk absent in guest | Confirm attachment to the correct stopped VM; inspect guest disks after startup. |
| Remove/detach refused | Shut down the VM and remove references first; preserve the error for support. |
| Stale status | Refresh and allow graceful guest operations time to finish. |

When reporting a problem, include VirtuFold version, host OS, action and error text. Remove private names, paths and guest information from shared logs/screenshots. Linux live tests have covered installation, disk-only boot, guest reboot, persistence and networking; they do not establish production readiness or support for every guest.
