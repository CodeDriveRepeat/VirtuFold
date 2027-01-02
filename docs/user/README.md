# VirtuFold user guides

Create access VLANs, attach guests, change VLAN IDs and remove unused networks with the [illustrated VLAN and LAN attachment guide](vlans.md).

Start with the [VM workflow](vm-workflow.md): create or import, configure, run and connect, protect and recover, then automate. VirtuFold’s networks, disks and OS images serve your VMs.

Choose your language. Each guide follows the same illustrated workflows. Button names stay in English to match the app. Available controls depend on your host and installed components.

- [English](en.md)
- [Français](fr.md)
- [Español](es.md)
- [Italiano](it.md)
- [Deutsch](de.md)

All five guides cover source selection, destination settings and review for disk and VM definition imports; powered-off snapshot creation, restore and deletion; supported formats, backend limits and recovery precautions.

The refreshed workflow screenshots render the current English interface with synthetic example resources. They show the available controls, not a real guest or a successful native recovery test. Host-specific controls may differ. Read the [capture scope and reproduction steps](screenshots.md).

The current beta is **0.3.9-beta.1**. Start with [VM lifecycle operations](vm-operations.md) for cloning, growth, independent offline backups, manager-open schedules and disk export, or [OpenTofu automation](opentofu.md) for provider 0.5.0 device and ordered-power workflows. Read [current features](../features.md) for backend/platform limits. Exact release guides are included with the installers; this online index follows main.

Installed guides are available at `/opt/virtufold/help` on Linux, `<installation>/user` on Windows and `VirtuFold.app/Contents/Resources/user` on macOS.

Terminal and OpenTofu: each guide includes the terminal workflow and the complete two-VM lab with OS setup, networking and readiness checks. [Runnable VM and networking samples](examples/README.md) are bundled with the local VirtuFold provider mirror. OpenTofu is bundled. New two-VM workspaces automatically pin the latest supported Ubuntu LTS for verified download on apply.

Version **0.3.8-beta.3** adds dashboard capacity budgets and configurable host reserves. Read [host capacity and minimum reserve](host-reserve.md) before allocating VMs; defaults are 2048 MiB RAM, 0 logical CPUs and 5 GiB disk. Capacity is checked before allocation and startup. Leave extra headroom for other applications while guests run.

Read [reopening, quitting and recovering the manager](runtime-recovery.md) for desktop relaunch, host-restart recovery and Linux shared-network access behavior.

Read [VM backup, restore and application rollback](backup-and-updates.md) for independent offline copies and managed Windows/Linux application updates.
