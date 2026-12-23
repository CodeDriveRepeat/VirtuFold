# VirtuFold

Run and manage virtual machines on your own computer using an interface inspired by cloud provider portals. Create VMs, install operating systems, manage disks and networks, and open a VM’s screen from the host or another computer.

## Releases

[**Download VirtuFold**](https://github.com/CodeDriveRepeat/VirtuFold/releases) · [What’s new](RELEASES.md)

Choose the installer for your computer from the release’s **Assets** list:

The latest beta is [VirtuFold 0.3.8-beta.3](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.8-beta.3).

| Your computer | Installer |
| --- | --- |
| Windows x64 | `Windows-x64.exe` |
| Debian/Ubuntu Linux x64 | `amd64.deb` |
| Intel Mac | See release Assets for availability |
| Apple Silicon Mac | `macOS-arm64.pkg` |

Download only platforms listed in that release. Apple Silicon currently runs x86-64 guests using slower software emulation. Windows 11 requires the supported Windows x64 runtime. Packages may be unsigned; use only downloads you trust.

## What you can do

- Create a VM and start its OS installer in one step.
- Import a copy of supported VirtualBox, Hyper-V or VMware disks.
- Create, restore and delete powered-off snapshots of supported managed VMs.
- View firmware, installation and the desktop without a guest network connection.
- Share a private, expiring console link through an SSH connection to the host.
- Change supported CPU, memory, display, disks, boot order and network settings while a VM is shut down.
- Organize local virtual networks, subnets, network interfaces and data disks.
- Download popular OS installers or use an ISO you already have.
- Use the local terminal and bundled OpenTofu to deploy VM/network configurations, including an automated two-VM Ubuntu lab.
- Check host deployment budgets on the dashboard and configure CPU, memory and disk headroom in Settings.
- Create Windows guests with UEFI and persistent TPM state where the installed runtime supports them. Windows 11 requires its supported Secure Boot and TPM configuration.

![VirtuFold virtual machine workspace](docs/user/images/workflows/vm-overview.png)

### Create and install a VM

Choose the operating system, CPU, memory, disks and network, then review the settings before starting installation.

![VM creation wizard](docs/user/images/workflows/create-review.png)

### Import a VM or save a recovery point

Use **Virtual Machines → Import** and follow **Source → Destination → Review + import**. Keep the source fully shut down; only standalone disks and supported BIOS `.vbox` definitions can be copied. Full source configurations, snapshot chains and source TPM state are not migrated. See the [import workflow and limits](docs/user/en.md#10-import-choose-the-source).

![Import review](docs/user/images/workflows/import-review.png)

Open a stopped VM’s **Snapshots** page to create a named recovery point, restore it or delete it. Restore replaces current VM-owned state and loses later changes. Independent disks/NIC resources must be detached for direct-QEMU operations; libvirt requires one managed BIOS disk without TPM/NVRAM. Local snapshots are not off-host backups. See the [snapshot workflow](docs/user/en.md#17-create-a-snapshot).

![Snapshot recovery points](docs/user/images/workflows/snapshots-list.png)

Workflow screenshots use the current English UI with synthetic example resources and mocked APIs; they are not live guest migration/restore evidence. The historical Windows guest capture below is retained separately.

### Networks and storage

Create shared virtual networks and subnets, then connect VM network interfaces. Add separate data disks when you need more storage.

![Create a virtual subnet](docs/user/images/workflows/create-subnet.png)

![Create a data disk](docs/user/images/workflows/create-data-disk.png)

### Run your guest operating system

Open the VM’s screen during installation and return to its desktop whenever it is running.

![Windows 11 guest desktop](docs/user/images/windows11-desktop.png)

## Get started

1. Install VirtuFold for Windows, Linux or macOS, then open it from your applications menu.
2. Open **Images** to download an OS installer, or use an existing ISO.
3. Choose **Virtual Machines → Create** and enter the VM’s name, memory, disk and network settings.
4. Choose **Create and start installation**. Complete the OS installation in the console.
5. Shut down the guest, eject the ISO under **Installation media**, then start the VM from its installed disk.

On Linux, **VirtuFold (QEMU)** provides the hardware and network workflows shown in the guides. The regular **VirtuFold** launcher keeps your existing libvirt VMs. Available controls vary by platform; the app explains missing prerequisites.

## View a VM from another computer

Open the VM’s **Connect** page. Enable SSH access on the host, follow the displayed tunnel command on the other computer, then open a private viewing link. Keep VirtuFold and the tunnel running. Viewing links expire after 15 minutes; **Revoke viewing links** disconnects shared viewers.

![VM console and remote viewing controls](docs/user/images/workflows/remote-viewing.png)

## Automate a lab with OpenTofu

Select **Open terminal**, choose a networking or VM/network sample and **Start terminal**. Run `tofu init`, `tofu validate`, and `tofu plan -out=lab.plan`; review before `tofu apply lab.plan`. The owner-only terminal uses your desktop account, and the bundled VirtuFold provider manages the same resources shown in the portal. Choose the two-VM lab sample for automatic Ubuntu OS setup, static networking and guest readiness checks on direct QEMU. Existing ISO workflows remain available. OpenTofu is bundled in the installer. New lab workspaces automatically discover and pin the latest supported Ubuntu LTS for verified download on apply. [Sample configurations and prerequisites](docs/user/examples/README.md).

![Terminal workflow](docs/user/images/workflows/terminal.png)

## Illustrated user guides

[English](docs/user/en.md) · [Français](docs/user/fr.md) · [Español](docs/user/es.md) · [Italiano](docs/user/it.md) · [Deutsch](docs/user/de.md)

Each guide shows the steps for creating and importing VMs, creating/restoring/deleting snapshots, connecting, changing hardware, managing storage and setting up networks.

Keep backups of important guests. Before removing a VM, save any data and recovery information you need: removal deletes its owned disks, firmware and TPM state. Independent data disks and the original ISO are retained.

Project-owned code uses [Apache-2.0](LICENSE); [third-party components](licenses/third-party/README.md) retain their own terms.
