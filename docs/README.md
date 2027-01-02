# VirtuFold documentation

[Download VirtuFold](https://github.com/CodeDriveRepeat/VirtuFold/releases) · [Release notes](../RELEASES.md)

VirtuFold is a cloud-style workspace for local VMs. Its networks, disks, OS images and automation support creating, running and protecting those VMs.

Start with the [VM workflow](user/vm-workflow.md): create or import → configure → run and connect → protect and recover → automate.

## Illustrated user guides

- [English](user/en.md)
- [Français](user/fr.md)
- [Español](user/es.md)
- [Italiano](user/it.md)
- [Deutsch](user/de.md)

Each guide covers creating and importing VMs, creating/restoring/deleting powered-off snapshots, installing an OS, connecting locally or remotely, changing hardware, and managing networks and storage.

## More information

| Page | What you will find |
| --- | --- |
| [Product scope](product-scope.md) | VM workflows and supporting resources. |
| [VM workflow](user/vm-workflow.md) | Create, configure, connect to and protect VMs. |
| [VM lifecycle operations](user/vm-operations.md) | Guided Ubuntu setup, restricted clone/grow, offline schedules and disk export. |
| [Access VLANs and LAN attachments](user/vlans.md) | Host-local switches, eligible Linux LAN bridges, membership and VLAN edits. |
| [OpenTofu automation](user/opentofu.md) | Saved-plan previews, apply/teardown, independent devices and ordered power. |
| [Offline backup and restore](user/backup-and-updates.md) | Bundle verification, original-identity restore and backend limits. |
| [Screenshot scope](user/screenshots.md) | Current UI examples, reproduction and synthetic capture provenance. |
| [Current features](features.md) | Available VM, storage, network and viewing features, with platform support. |
| [Release notes](../RELEASES.md) | What is included in each release and where to download it. |
| [Snapshot recovery](user/snapshot-recovery.md) | Recovering a direct-QEMU VM after an interrupted restore. |
| [Safe use](../SECURITY.md) | Protecting viewing links, guest data and backups. |
| [Future features](../ROADMAP.md) | Features planned for later versions. |
| [Software licenses](../licenses/third-party/README.md) | License information for VirtuFold and included components. |
| [Stable release qualification](release/stable-readiness.md) | Current reviewed source, completed checks, prioritized native/security/recovery gates and final signed-package requirements. |

The current beta is **0.3.9-beta.1**. Online documentation follows main; use the [release-tagged guides](https://github.com/CodeDriveRepeat/VirtuFold/tree/v0.3.9-beta.1/docs/user) or the guide ZIP from that release for an exact source baseline. Stable native and final-package acceptance remains separate from source-level feature availability.
