# VirtuFold

**A cloud-style workspace for virtual machines on your computer.**

Create or import a VM, configure its compute, disks and network, install its operating system, then connect, protect and automate it from one local portal. Networks, storage, OS images and OpenTofu support that VM lifecycle.

[Hearthplane](https://github.com/CodeDriveRepeat/Hearthplane) is the separate project for a broader local cloud: managed databases, containers, Kubernetes, App Services and service catalogs. VirtuFold stays focused on VMs and the resources they need. See the [product scope](docs/product-scope.md).

## Releases

[**Download VirtuFold**](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.8-beta.3%2Binstallers.1) · [What’s new](RELEASES.md)

The latest beta is **0.3.8-beta.3**, available for Windows, Linux, Intel Mac and Apple Silicon. Stable release qualification is still open; see the [readiness checklist](docs/release/stable-readiness.md) for supported-host, recovery and final signed-package requirements.

| Your computer | Download |
| --- | --- |
| Windows x64 | [Windows installer](https://github.com/CodeDriveRepeat/VirtuFold/releases/download/v0.3.8-beta.3%2Binstallers.1/VirtuFold-0.3.8-beta.3-Windows-x64.exe) |
| Debian/Ubuntu Linux x64 | [Linux package](https://github.com/CodeDriveRepeat/VirtuFold/releases/download/v0.3.8-beta.3%2Binstallers.1/virtufold_0.3.8-beta.3_amd64.deb) |
| Intel Mac | [Intel Mac package](https://github.com/CodeDriveRepeat/VirtuFold/releases/download/v0.3.8-beta.3%2Binstallers.1/VirtuFold-0.3.8-beta.3-macOS-x86_64.pkg) |
| Apple Silicon Mac | [Apple Silicon package](https://github.com/CodeDriveRepeat/VirtuFold/releases/download/v0.3.8-beta.3%2Binstallers.1/VirtuFold-0.3.8-beta.3-macOS-arm64.pkg) |

[Download the illustrated guides and examples](https://github.com/CodeDriveRepeat/VirtuFold/releases/download/v0.3.8-beta.3%2Binstallers.1/VirtuFold-0.3.8-beta.3-User-Guides.zip) · [Verify downloads with SHA256SUMS.txt](https://github.com/CodeDriveRepeat/VirtuFold/releases/download/v0.3.8-beta.3%2Binstallers.1/SHA256SUMS.txt)

Close VirtuFold before updating and back up important guests. Current published installers are unsigned, and macOS packages are not notarized. Apple Silicon currently runs x86-64 guests using slower software emulation. Windows 11 requires the supported Windows x64 runtime.

## The VM workflow

1. **Create or import:** choose an OS installer or copy a supported existing VM disk.
2. **Configure:** review CPU, memory, firmware, VM disks and network connections against host capacity.
3. **Run and connect:** start the VM, install its OS and open its console locally or through a private viewing link.
4. **Protect and recover:** use powered-off snapshots and independent backups, and review retained state after an interrupted operation.
5. **Automate:** describe repeatable VM and network deployments with the local terminal and OpenTofu.

See the [VM workflow guide](docs/user/vm-workflow.md) for the available controls and limitations. Source-tree documentation can describe work newer than the published beta; check [release notes](RELEASES.md) before relying on a downloaded installer.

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

![VirtuFold dashboard with host capacity and network topology](docs/user/images/workflows/lab-overview.png)

The workflow screenshots use example resources in the English interface. Older screenshots may label **VM overview** as **Lab Overview**.

### Create and install a VM

Choose the operating system, CPU, memory, disks and network, then review the settings before starting installation.

![VM creation wizard](docs/user/images/workflows/create-review.png)

### Import a VM or save a recovery point

Use **Virtual Machines → Import** and follow **Source → Destination → Review + import** to copy a supported disk or BIOS `.vbox` definition. Keep the source VM shut down until the copy finishes. See the [supported formats and import steps](docs/user/en.md#10-import-choose-the-source).

![Import review](docs/user/images/workflows/import-review.png)

Open a stopped VM’s **Snapshots** page to create a named recovery point, restore it or delete it. Restoring replaces the VM’s current state and discards later changes. Keep separate backups of important guests. See the [snapshot steps and requirements](docs/user/en.md#17-create-a-snapshot).

![Snapshot recovery points](docs/user/images/workflows/snapshots-list.png)

### Keep capacity for the host

**VM overview → Host capacity** shows CPU, memory and storage budgets after host reserves and active VM commitments. Configure **Settings → Minimum host reserve** before deploying; defaults are **2048 MiB RAM, 0 logical CPUs and 5 GiB disk**. Increase the reserves to suit your operating system and other applications. The example below uses a 1-CPU reserve.

VirtuFold checks available capacity before allocation and startup. Leave extra headroom for other applications, which can consume resources while guests run. [Host capacity and reserve guide](docs/user/host-reserve.md).

![Host capacity and minimum reserve settings](docs/user/images/workflows/appearance.png)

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

The installers include **OpenTofu 1.13.13+virtufold.1** and the **VirtuFold provider 0.3.0**. Select the terminal icon (**Open terminal**), choose a networking or VM/network sample and select **Start terminal**. The owner-only terminal runs under your desktop account and manages the same resources shown in the portal.

Run `tofu init`, `tofu validate` and `tofu plan -out=lab.plan`; review the plan before running `tofu apply lab.plan`.

![Local terminal and sample selection](docs/user/images/workflows/terminal.png)

Choose **Two VMs: OS setup and checks (direct QEMU)** for automatic Ubuntu OS/account setup, static lab networking and authenticated guest readiness checks. Configure your SSH public key and an available accelerator as described in the [sample instructions](docs/user/examples/README.md#fully-automated-two-vm-lab). New lab workspaces discover and pin the latest supported Ubuntu LTS for verified download on apply; existing workspaces retain their pins. Automatic guest setup requires direct QEMU; libvirt retains the ISO installation workflow.

![Automated two-VM Ubuntu lab sample](docs/user/images/workflows/automated-lab.png)

## Illustrated user guides

[English](docs/user/en.md) · [Français](docs/user/fr.md) · [Español](docs/user/es.md) · [Italiano](docs/user/it.md) · [Deutsch](docs/user/de.md)

Each guide shows the steps for creating and importing VMs, creating/restoring/deleting snapshots, connecting, changing hardware, managing storage and setting up networks.

Keep backups of important guests. Before removing a VM, save any data and recovery information you need: removal deletes its owned disks, firmware and TPM state. Independent data disks and the original ISO are retained.

Project-owned code uses [Apache-2.0](LICENSE); [third-party components](licenses/third-party/README.md) retain their own terms.

[VM lifecycle operations](docs/user/vm-operations.md) covers diagnostics, automated Ubuntu provisioning, cloning, disk growth, scheduled offline backups and disk portability in current source builds.

### OpenTofu automation

Source builds with provider 0.4.0 add **OpenTofu automation** in the sidebar to open a persistent workspace, preview changes, apply a reviewed saved plan and preview teardown. The bundled provider manages VMs and networking; the Ubuntu sample includes OS setup and apply-time guest readiness. Repeat previews report convergence, and native state locking protects concurrent commands. See the [workflow and recovery guide](docs/user/opentofu.md). Teardown deletes infrastructure; use snapshots or backups for guest-data recovery.

Single-host VM management is the current parity target. The [vSphere comparison and delivery plan](docs/engineering/single-host-parity.md) records implemented limits, planned work and acceptance gates. Provider 0.5.0 adds independent disks/NICs, attachments and dependency-ordered power; full feature parity and native release qualification remain open.
