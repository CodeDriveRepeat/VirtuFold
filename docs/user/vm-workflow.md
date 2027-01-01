# A cloud-style workflow for VMs

For separate access VLANs, see [create, attach, edit and remove VLAN networks](vlans.md), including host-local and prepared-LAN limits.

VirtuFold is a local VM workspace with resource pages, guided provisioning, a browser console and repeatable automation. Your computer supplies the compute and storage; the portal manages VMs and the resources they need.

## 1. Create or import

Choose **Images** to find an OS installer, or use an ISO you already have. Open **Virtual Machines → Create** to prepare a new VM. To reuse an existing guest, choose **Import** and copy a supported disk or BIOS `.vbox` definition. Keep the source shut down throughout import. See the [illustrated create and import steps](en.md).

## 2. Configure VM resources

Review CPU, memory, firmware, system disk, installation media and VM network interfaces before creation. Use virtual networks and subnets to connect guests, and independent data disks for storage that should survive VM removal. Host reserves leave headroom for the desktop and other applications. Check [host capacity](host-reserve.md) before allocating more resources.

Available accelerators and controls depend on your platform. On Linux, the regular launcher manages existing libvirt VMs; **VirtuFold (QEMU)** provides the direct hardware and network workflows shown in the guides. Isolated direct-QEMU subnets need static guest addresses; routing between subnets and compatible Windows TAP bridges need host configuration. See [current features and platform support](../features.md).

## 3. Run and connect

Start the VM and open **Connect** to follow firmware boot, OS installation and the guest desktop. After installation, shut down, eject the ISO and start from disk. VM pages provide supported power and hardware actions. For viewing from another computer, use an authenticated SSH tunnel and a private, expiring console link; keep the host manager and tunnel running.

## 4. Protect and recover

Create powered-off snapshots for supported managed VMs before changes. A snapshot replaces the same VM’s state when restored; it is not a separate backup. Keep independent copies of important guest data and recovery information. Read [backup and restore scope](backup-and-updates.md) before making or restoring an offline backup.

After an interrupted operation, review the retained resources and follow [manager recovery](runtime-recovery.md) or [snapshot recovery](snapshot-recovery.md) before retrying. Application updates and rollback protect the manager; they do not replace VM backups. Source documentation may describe changes newer than your downloaded installer: check its [release notes](../../RELEASES.md).

## 5. Automate VM deployments

In builds containing provider 0.4.0, use [OpenTofu automation](opentofu.md) for saved-plan previews, apply, teardown and recovery. Open the local terminal to use bundled OpenTofu and the VirtuFold provider. Review a plan before applying it. The samples cover VM definitions and their networks, including a two-VM Ubuntu lab with guest setup and readiness checks. They manage the same resources as the portal. Keep configuration, state and lock files, and use the [sample prerequisites and recovery instructions](examples/README.md).

Guest setup may install software inside a VM. That software remains guest-managed; VirtuFold does not turn it into a managed cloud service.

## VirtuFold and Hearthplane

VirtuFold focuses on the VM lifecycle and supporting VM resources. [Hearthplane](https://github.com/CodeDriveRepeat/Hearthplane) is the separate project for a broader local cloud, including managed databases, containers, Kubernetes, App Services and service catalogs. Read the [product scope](../product-scope.md) for the boundary. This does not imply shared live state, automatic VM transfer or an integration between the projects.
