# Veyra user manual

[Français](fr.md) · [Español](es.md)

Veyra manages local virtual machines, networks and disks. It is for anyone who wants to run a lab or learn infrastructure skills. The Linux backend controls real QEMU/KVM resources through system libvirt; Windows and macOS alpha packages use bundled QEMU directly. Read confirmations carefully: actions can change or delete real guest data.

Screenshots show the real interface with fictional documentation data. They do not show a real user's computers. Interface labels remain in English in this release.

## Install and start

Linux uses KVM with system libvirt. Windows and macOS package candidates use direct QEMU x86-64 with TCG software emulation. These are alpha candidates pending platform verification and release signing; no published download or production qualification is implied.

For the planned Debian/Ubuntu package, once the release artifact is available:

```sh
sudo apt install ./veyra_0.3.0~alpha1_amd64.deb
```

The package name describes a planned alpha artifact, not a promise that it has been published or qualified on your system. Use the release's checksum and installation notes. Start **Veyra** from the application menu after installation.

### Windows package candidate

Run the candidate **Veyra-Windows-x64** installer when supplied by the project. It installs for your user under `%LOCALAPPDATA%\Programs\Veyra`, without requiring a system-wide administrator installation. Open **Veyra** from Start. The installer includes Node and QEMU; do not install libvirt. The optional **Open Veyra when I sign in** task is unchecked by default. Select it only if desired; disable the resulting startup entry later through Windows startup controls.

### macOS package candidate

Open the candidate **Veyra-macOS-<architecture>.pkg** appropriate to your host architecture. It installs **Veyra.app** in `/Applications`; launch it from Applications. Node and QEMU are included. Signing/notarization and native platform verification remain pending; do not bypass a security warning to run an untrusted build. To opt into login startup, add Veyra using the operating system's Login Items controls; remove that item to disable it.

### Windows/macOS workflow and limits

Open **Virtual Machines → Install from ISO**, enter a name and absolute installer path, choose CPU, memory and system-disk size, and choose **Offline** or **Internet (NAT)** under **Virtual network**. Create and start the VM. A native QEMU window opens automatically; there is no separate **Open console** action. Finish the guest installation, shut down, eject the ISO, then start from disk. Files are stored under `~/VMs/Veyra` (`%USERPROFILE%\VMs\Veyra` on Windows). Removing a stopped VM deletes its profile, system disk and private installer copy; the original ISO stays.

These candidates emulate x86-64 guests using TCG only. Hardware acceleration is not enabled, so installation and guest operation may be slow, especially on an ARM Mac. Offline supplies no guest network adapter. Internet (NAT) uses QEMU user networking; it does not provide a shared internal network between VMs or selectable host NICs. Custom networks/subnets, secondary data-disk attachment and temporary workspaces below are Linux-only. Storage and Images on these platforms show VM-owned disks/media rather than a libvirt pool. **Reboot VM** performs an immediate hard reset and can lose unsaved work; **Shut down** requests graceful guest poweroff.

Keep the service running while guests run and shut guests down before quitting or restarting it. Direct-QEMU runtime tracking is held by that process; crash recovery and reattachment to surviving QEMU processes are not qualified. File persistence does not mean running guests can be recovered automatically after a service failure.

### Source setup (Linux)

For a source checkout, install Node 22 and the Linux dependencies: `qemu-system-x86`, `qemu-utils`, `libvirt-daemon-system`, `libvirt-clients`, `python3-libvirt`, `iproute2`, `virt-viewer`, and `xdg-utils`. Enable hardware virtualization in firmware if needed. Your ordinary user must have permission to use `qemu:///system`; a running default directory storage pool and an active network are required. Ask your administrator to configure access if necessary. Do not run the browser service as root.

From `apps/desktop`:

```sh
npm ci
npm run build
npm start
```

Open [Veyra locally](http://127.0.0.1:1422). Keep the service running while you work. Closing the browser does not shut down running VMs. Do not expose this local service to the internet.

### Icon and optional login startup

For a source installation, run `npm run install-launcher`. Linux gets an application-menu entry; development Windows/macOS launchers are desktop command files. These source launchers are separate from the packaged Start-menu and Applications launchers described above. They depend on Node and the checkout staying at the same paths.

Enable login startup with `npm run install-launcher -- --autostart`. Disable it with `npm run install-launcher -- --disable-autostart`. For the Linux package, the equivalent command is `/opt/veyra/node /opt/veyra/scripts/launcher.mjs --autostart` (use `--disable-autostart` to disable). This is opt-in startup at your user login, not a boot-time server. Only one service can occupy port 1422.

## Find your resources

![Overview with fictional lab data](images/overview.png)

**Lab Overview** lists local host resources. **Refresh host** reloads their current state. **Virtual Machines** lets you search by name or network and filter by state. Existing libvirt VMs can appear alongside Veyra-created machines; appearance in the list does not mean Veyra owns all their files. Use the persistent Veyra controls for installation and removal.

## Create a network and subnet (Linux)

![Network form](images/networks.png)

1. Open **Virtual Networks** (or **Subnets**).
2. Enter a unique **Network name** and private **Subnet (CIDR)**, for example `192.168.180.0/24`. Avoid your physical LAN, VPN and other virtual networks.
3. Choose **Internal · guests and host only** for a local lab. Guests can reach peers and the host; this is not isolation from the host itself. Libvirt does not forward this network to the outside.
4. Choose **Internet · NAT** for outbound access. **Host routing table** follows host routing; selecting an **Outbound NIC** restricts forwarding to that physical interface. For example, select the currently connected Wi-Fi or Ethernet interface. A disconnected or changed interface can break internet access.
5. Select **Create network**. Check its subnet, gateway, DHCP range and active state in the table.

Each created network has one subnet. The first usable address is the host gateway and DHCP allocates guest addresses. The Subnets page shows this relationship; it is not a general subnet editor. NAT does not automatically publish guest services to the internet. Remove only networks you no longer need, after removing VM references. Backend checks may refuse removal while a VM uses the network.

## Install a persistent VM from ISO (Linux)

![VM installation form](images/vms.png)

1. Obtain a compatible Linux x86-64 installer ISO from its publisher. Verify its download. The current installer flow uses BIOS and VirtIO networking; UEFI, TPM and Windows 11 installation are not qualified here.
2. Open **Virtual Machines → Install from ISO**. Enter a unique **VM name** and the absolute local **Installer ISO** path.
3. Choose **Virtual network**, CPU count, memory in MiB and system-disk capacity in GiB. Leave enough resources for the host. Leave **Serial port (optional)** blank for normal use; it is an advanced localhost collector setting.
4. Select **Create persistent VM**. Veyra creates a system disk and a private installer copy in the default storage pool. Your source ISO stays unchanged.
5. Select **Start VM**, then **Open console**. Complete the guest installer in the separate viewer. Choose the new virtual system disk, not a host device.
6. Shut the guest down. When the state is **shut off**, use **Eject ISO**, then **Start VM** to boot the installed disk.
7. Use **Reboot VM** or **Shut down** as needed. Graceful requests depend on guest support and may take time. Use **Refresh VMs** or **Refresh host** to check completion.

Persistent definitions and disks survive browser closure. Removing a stopped Veyra VM deletes its owned system disk and installer copy. It does not delete the original ISO or separate data disks. Back up important data before removal. Do not use Veyra-managed disks as backing files for other images or manage them concurrently in another tool.

## Create, attach and remove data disks (Linux)

![Persistent data disk controls](images/disks.png)

1. Open **Disks**. Enter **Capacity (GiB)** and select **Create data disk**. QCOW2 is sparse: virtual capacity and actual host space used differ; host storage can still fill later.
2. Shut down the target Veyra VM. Select it under **Target VM**, then **Attach disk**.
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
| Port already in use | Open the existing service or stop your previous Veyra process before launching another. |
| Inventory or permission error | Check system libvirt access, service state, KVM availability and default pool. Do not bypass host security. |
| VM does not start | Check memory, free storage, image compatibility and the displayed error. |
| ISO path rejected | Use an absolute readable regular file path to a genuine ISO. |
| Guest boots installer again | Shut down, eject ISO, and start again. |
| Console does not open | Install `virt-viewer`; check the host desktop session. |
| No guest internet | Check DHCP address, guest route/DNS, NAT mode and selected outbound NIC. Internal mode has no outbound forwarding. |
| Disk absent in guest | Confirm attachment to the correct stopped VM; inspect guest disks after startup. |
| Remove/detach refused | Shut down the VM and remove references first; preserve the error for support. |
| Stale status | Refresh and allow graceful guest operations time to finish. |

When reporting a problem, include Veyra version, host OS, action and error text. Remove private names, paths and guest information from shared logs/screenshots. Linux live tests have covered installation, disk-only boot, guest reboot, persistence and networking; they do not establish production readiness or support for every guest.
