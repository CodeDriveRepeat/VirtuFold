# VM backup, restore and application rollback

Backups protect guest state; application rollback protects application files. Rolling back VirtuFold does not roll back guest disks or settings.

## Back up a powered-off VM

1. Shut down the guest and wait for **Shut off**. Do not use another VM manager during the operation.
2. Open **Virtual Machines → your VM → Backups**.
3. Enter an absolute path to a **new folder** with an existing parent, outside VM storage and snapshot directories. Prefer a private backup volume on another device.
4. Select **Create verified backup** and keep VirtuFold open until completion.
5. Keep the complete folder, including `manifest.json` and `files/`. Use **Verify backup** after copying it elsewhere.

![Example verified offline backup and schedule controls](images/workflows/backup-verified.png)

For periodic copies, use **Scheduled offline backups** on the same VM page. Set the interval and recovery-point count. Schedules require an open manager and a confirmed stopped guest; running or unresolved guests wait for another attempt. See [schedule behavior and retention](vm-operations.md#protect-and-recover). These local copies do not protect against loss of the host disk.

Bundles contain independent copies, a versioned manifest, byte counts and SHA256 digests. Files and supported directory metadata are flushed before publication. Failed or interrupted copies do not appear as completed backups and never replace an existing bundle. Space checks are conservative, including direct-QEMU virtual disk capacities and a free-space reserve.

Backups are **not encrypted**. They can contain guest credentials, firmware, TPM state and cloud-init keys. Choose access-controlled or externally encrypted storage. Checksums detect corruption; they do not authenticate an untrusted author.

### Supported scope

- **Direct QEMU on Windows/Linux:** stopped, owned guests with standalone qcow2 disks. Includes the system disk, owned attached and detached data disks, supported BIOS/UEFI settings, persistent TPM state, installer copy, cloud-init seed and readiness identity. Firmware and TPM identities are never regenerated to force restore.
- Detach independent disks and NIC resources first. Backing chains, external-data files and qcow2 encryption are refused. Encryption inside the guest, such as BitLocker with its original TPM state, is distinct from qcow2 encryption.
- **Linux libvirt:** managed x86-64 Q35 BIOS guests with one owned qcow2 root disk, one managed VirtIO network interface and optional owned installer. Unknown devices, external serial connections, TPM/NVRAM, custom emulator paths, snapshot history and backing chains are refused rather than omitted. Existing history is left unchanged; this feature does not consolidate snapshots.
- RAM and snapshot history are not included. This is VM backup, not whole-host disaster recovery. Required network definitions are recorded for recovery reference; matching networks must already exist before restore. Networks are not silently provisioned or substituted.

## Restore after loss

1. Prepare a compatible host/backend and explicitly recreate the original required network definitions. Bundles are backend-specific. Direct bundles record network and parent VNet definitions/identities; libvirt bundles record original network XML. Obtain administrator help for host/network recovery, and do not edit registries while a manager is running.
2. Open **Virtual Machines → Restore backup**, enter the bundle path and select **Verify backup**.
3. Review identity, backend and date, then select **Restore stopped VM**. The original UUID/name must be absent. Existing guests, volumes and destination folders are never overwritten.
4. Review configuration before starting. The target runtime must support the saved accelerator, firmware, devices and guest profile; restore does not downgrade security settings to adapt to a new host.
5. Test the guest and keep the original backup until restoration is verified.

![Restore review with the original identity still present](images/workflows/restore-review.png)

This synthetic example keeps the original VM present, so restore is disabled. Do not delete a working guest merely to try the control. Integrity verification checks the bundle's files; it does not establish that the target runtime, network dependencies or guest boot are ready. Review the supported scope and test on a disposable compatible host.

Test on an isolated compatible host before depending on a backup. Never run two copies with the same MAC, IP, UUID or cloud identity on the same network. Do not delete a working guest just to test a backup.

Direct restore verifies staged files before atomic publication. Libvirt volume allocation/upload/definition takes multiple steps: interruption retains ownership journals and allocated volumes for explicit recovery. Interrupted records remain unresolved, never ready. Preserve the journal and bundle; do not delete shared volumes or regenerate TPM state as a shortcut.

## Application updates and rollback

Managed updates require **new Windows/Linux packages containing `application-update.json` and the stable installed launcher**. Older packages need a normal installer/package-manager upgrade first. macOS packages and source launches do not gain this entry point automatically.

Packages produce `VirtuFold-<version>-<platform>-<arch>-update.tar.gz` plus `.manifest-sha256`. Obtain matching files from a trusted source, verify publisher/checksum information where available, and extract the complete application into a private local directory. A sidecar digest alone is not publisher authentication. The tool does not fetch remote code.

1. Make verified guest backups first.
2. Shut down managed guests, finish operations, close host terminals, and quit **every** manager using **Settings → Application → Quit VirtuFold manager**. Do not use another host tool during maintenance. Authenticated idle network workers may be stopped during preparation.
3. Run the installed tool as the same desktop account, **not root**, supplying the extracted directory and trusted manifest digest.

Linux:

```sh
/opt/virtufold/node /opt/virtufold/scripts/update-cli.mjs status
/opt/virtufold/node /opt/virtufold/scripts/update-cli.mjs apply --candidate /absolute/path/to/application --manifest-sha256 EXPECTED_SHA256 --backend direct
/opt/virtufold/node /opt/virtufold/scripts/update-cli.mjs rollback --backend direct
```

Use `--backend libvirt` for the normal Linux manager. Windows PowerShell:

```powershell
$VirtuFoldApp = Join-Path $env:LOCALAPPDATA 'Programs\VirtuFold'
& "$VirtuFoldApp\node.exe" "$VirtuFoldApp\scripts\update-cli.mjs" status
& "$VirtuFoldApp\node.exe" "$VirtuFoldApp\scripts\update-cli.mjs" apply --candidate 'D:\Updates\VirtuFold' --manifest-sha256 EXPECTED_SHA256 --backend direct
& "$VirtuFoldApp\node.exe" "$VirtuFoldApp\scripts\update-cli.mjs" rollback --backend direct
```

4. The tool validates platform, full inventory/hashes and space, stages a complete version, and retains the previous application. A real startup health child checks frontend assets, host API and basic saved-profile/runtime compatibility without booting a user's guest. Failed startup restores the previous pointer. The health child stops when its updater parent disconnects.
5. Reopen the installed shortcut. **Settings → Application updates and rollback** shows version and rollback availability.

Updates live in the profile's `.virtufold/application/` directory. They do not overwrite base Windows executables or Linux package-owned files. Retained releases consume space; no automatic pruning deletes the previous version. A later OS package upgrade supersedes overlays tied to the old base identity. Update the stable base with the package manager/installer too.

Rollback validates and health-checks the retained version first. It can refuse if old code cannot read current guest configuration or ownership is unresolved. It never rewrites guest data to force compatibility. Interrupted transactions recover to the last committed application before launch; invalid journals and ambiguous resources remain protected.

These checks do not replace native installed-guest, upgrade/reboot or signing qualification. Keep independent backups and qualify downloaded packages on supported hosts before broad deployment. See the [stable release checklist](../release/stable-readiness.md) for the remaining acceptance requirements.

### Preparing a native installer upgrade or removal

Shut down guests, finish operations and quit every manager before replacing or
removing the installed application. With a current package, run the installed
CLI as your ordinary account to stop authenticated idle network workers and
check that your profile is ready:

```sh
/opt/virtufold/node /opt/virtufold/scripts/update-cli.mjs prepare-package
```

For the direct-QEMU backend add `--backend direct`. On Windows run `node.exe`
and `scripts/update-cli.mjs` from your installed application directory. This
command refuses live or unresolved guest ownership; it does not stop guests.
It does not reserve the installation indefinitely: keep the application closed
while running the native installer afterward.

The installed launcher verifies the base package before selecting an application
version. If an interrupted upgrade leaves incomplete or changed package files,
startup asks you to repair or reinstall with the native installer. Preserve your
guest data and backups while repairing the application; the launcher does not
activate an overlay to hide a damaged base installation.

The Linux package manager checks processes across local accounts, including
distribution QEMU and TPM processes. Other users may also need to stop their
guests. While a package transaction holds `/run/virtufold-package-maintenance`,
new managers and managed updates refuse to start. Let the package manager
finish or retry its failed transaction; do not delete that marker to bypass it.

On Windows, current installers retain a registered, stopped previous application
tree in a hidden sibling directory named `.VirtuFold.previous-<UUID>` (using your
chosen installation directory's name). An interrupted installation is journaled
outside the application directory; rerun Setup for that same directory to
recover it. A failed new payload may be retained as `.VirtuFold.failed-<UUID>`.
Unknown files in these trees are preserved. These retained trees consume disk
space and are not automatically pruned. They are recovery material: do not run
an old uninstaller from inside a retained tree. Use the current registered
uninstaller for normal removal. Application trees are separate from VM backups;
retain independent guest backups before package maintenance.

### Rollback support limits

Use the installed managed-update rollback command for a retained compatible
application version. Native package downgrade is a separate operation: downgrade
to the older unguarded published Linux package is not qualified and must not be
used as a supported recovery path. Preserve guest folders and use package repair
or a qualified retained version when the installed application needs recovery.

A successful application rollback does not restore guest data or establish
recovery from power loss while a guest was running. Verify restored guest data
and boot before relying on a backup; keep another copy on a separate device.
