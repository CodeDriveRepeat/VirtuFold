# VirtuFold

**A cloud-style workspace for virtual machines on your computer.** Create or import, configure, run, protect and automate VMs. Disks, networks and OS images support those VM workflows.

Broader local cloud services—managed databases, containers, Kubernetes and application deployment—belong to the separate [Hearthplane](https://github.com/CodeDriveRepeat/Hearthplane) project.

[Download an installer](https://github.com/CodeDriveRepeat/VirtuFold/releases) · [Illustrated user guides](../../docs/user/README.md) · [Current features](../../docs/features.md)

![VirtuFold VM workspace](../../docs/user/images/workflows/vm-overview.png)

Create a VM, choose an ISO and select **Create and start installation**. Use **Connect** to see its screen during installation and while it runs. After installing the OS, shut down, eject the ISO and start from disk.

On Linux, the regular launcher keeps existing libvirt VMs; **VirtuFold (QEMU)** opens the direct hardware and network workflows. Available options depend on the host and installed components.

Follow the [VM workflow guide](../../docs/user/vm-workflow.md) for the complete lifecycle and current limits.
