# Recover an interrupted snapshot restore

If a direct-QEMU restore is interrupted and VirtuFold reports that recovery is required, keep the VM stopped and preserve its files before making further changes.

1. Close every VirtuFold instance using the VM and confirm that its QEMU and software TPM processes have stopped.
2. Back up the VM folder, `.restore-<uuid>.json` journal and the staging and recovery folders named in that journal.
3. Identify a complete copy of either the original VM or the restored snapshot. Check the VM identity, disks, firmware variables and TPM state together.
4. Return that complete directory to the VM’s UUID path. Remove the restore journal and stale operation lock only after reconciling the files.
5. Reopen VirtuFold, review the VM configuration and start the guest.

Keep each recovery point’s disks, firmware and TPM state together. Mixing files from different points in time can make protected guest data inaccessible. If you cannot identify a complete consistent copy, preserve all files and seek help before proceeding.

[Snapshot workflow](en.md#17-create-a-snapshot)
