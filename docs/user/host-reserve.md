# Host capacity and minimum reserve

**Lab Overview → Host capacity** shows CPU, memory and VM storage budgets. Use **Refresh capacity** for a fresh reading; the overview refreshes every ten seconds.

In **Settings → Minimum host reserve**, configure memory in MiB, CPU in logical CPUs and disk in GiB, then select **Save host reserve**. Defaults are **2048 MiB RAM, 0 logical CPUs, 5 GiB disk**. Minimum accepted memory and disk reserves are 512 MiB and 1 GiB. Increase these values for the applications running alongside your VMs. An oversized reserve safely blocks deployments until you lower it or release resources.

Before creating, importing, configuring or starting a VM, VirtuFold checks the required resources. CPU budgeting subtracts active VM allocations and the configured CPU reserve. Memory budgeting conservatively subtracts full configured RAM for active VMs from current available memory as well as respecting total host RAM. Storage budgets include space for unallocated growth of existing sparse VM and independent disks, plus copies needed for imports and cloud images. Unknown VM usage or unavailable capacity measurements block admission. Independent disk creation also checks storage.

The two-VM OpenTofu sample checks the complete lab budget before creating its virtual network. Each VM mutation checks again, so a saved plan cannot bypass a later resource shortage. Admission and startup share the service's resource queue; direct-QEMU creation, startup, disk allocation, snapshot changes and ISO mounting share a cross-process registry lock. A competing manager may return a busy/conflict message; wait for its operation to finish, refresh capacity and retry. Do not remove an unresolved lock manually.

These are admission checks, not operating-system reservations, CPU affinity, continuous enforcement or a guarantee against host exhaustion. Other applications and hypervisor clients can consume resources after a check; use appropriate host limits and headroom. Separate libvirt manager instances do not share a transaction with external clients. RAM accounting is deliberately conservative and may reject a deployment that would otherwise fit. Reserve changes affect subsequent operations and do not stop existing guests.

![Host resource budgets](images/workflows/lab-overview.png)
![Host reserve settings](images/workflows/appearance.png)
