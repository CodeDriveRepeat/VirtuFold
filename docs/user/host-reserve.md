# Host capacity and minimum reserve

**VM overview → Host capacity** shows CPU, memory and VM storage budgets. The overview refreshes every ten seconds; select **Refresh capacity** for a fresh reading.

In **Settings → Minimum host reserve**, set the headroom to keep for your operating system and other applications, then select **Save host reserve**.

| Resource | Default reserve | Minimum |
| --- | --- | --- |
| Memory | 2048 MiB | 512 MiB |
| CPU | 0 logical CPUs | 0 |
| Disk | 5 GiB | 1 GiB |

VirtuFold checks capacity before creating, importing, configuring or starting a VM. Independent disk creation also checks storage. Budgets account for active VM allocations, sparse disk growth and copies needed for imports or cloud images. Memory estimates include the full configured RAM of active VMs and can be conservative.

The two-VM OpenTofu sample checks the complete lab budget during apply before creating its network. Provider 0.4.0 uses an apply-time deployment check so a depleted deployment budget does not prevent teardown; see [OpenTofu automation](opentofu.md). Each allocation and startup checks capacity again.

If capacity is insufficient, free resources, reduce the planned VM size or adjust the reserve. Missing measurements or unknown VM usage also block allocation. For a busy/conflict message, wait for the other operation to finish, refresh capacity and retry. Preserve unresolved operation locks for recovery.

Reserves apply when operations begin. Other applications can consume resources while guests run, so leave enough headroom for peak use. Changing a reserve affects subsequent operations; existing guests keep running.

![Host resource budgets](images/workflows/lab-overview.png)
![Host reserve settings](images/workflows/appearance.png)
