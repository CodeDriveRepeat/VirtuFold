# VM lifecycle operations

These workflows are present in the 0.3.9-beta.1 source tag and current main; earlier installers differ. Controls depend on the selected backend and host prerequisites. An unavailable backend does not establish that a guest stopped. Screenshots below use synthetic example resources; native platform qualification remains separate.

## Check the host and network

Open **Settings** and refresh **Host and VM readiness**. Review the reported runtime, acceleration, firmware, capacity and network prerequisites before creating a VM. VM network diagnostics explain the current attachments and subnet configuration without changing settings. They do not install a bridge, add routes or configure port forwarding. Prepare required host networking separately.

## Provision an Ubuntu VM

In **Virtual Machines**, choose **Automated Ubuntu VM** on a direct-QEMU backend. Prepare an owned subnet first. Choose the VM resources and an available accelerator, enter the guest account and SSH public key, and select an unused static address in that subnet. Avoid reserved gateway, DNS and DHCP addresses and the separate management NAT range shown in the form.

Review the image URL and SHA-256, account, resources, address and optional packages. Choose **Create and verify Ubuntu**. The manager downloads and checks the image, provisions the guest and checks authenticated guest readiness. A QEMU process alone is not readiness. If startup or verification fails, open the retained VM and inspect its configuration; use the retry control after resolving the cause. Keep the manager open during provisioning. The ISO creation workflow remains available for manual OS installation.

## Clone or grow a stopped VM

Open the VM's **Overview → Clone and grow** controls. These actions support an owned, stopped BIOS VM with one standalone system disk, without TPM, protected firmware, extra disks, independent NIC resources or internal snapshots. Cloning automated/cloud-init VMs is unavailable.

Before cloning, generalize the source guest's machine identity, hostname and SSH host keys inside the guest, then shut it down. Confirm that preparation and choose a new name. The clone receives fresh VM and NIC identities and starts Offline. Guest disk contents are copied; review the guest identity before attaching a network.

![Clone review for a supported stopped BIOS VM](images/workflows/clone-review.png)

To grow the system disk, enter a larger whole-GiB capacity up to 512 GiB. Keep a separate backup first and leave room for the staged disk. After growth, start the guest and expand its partition and filesystem using guest OS tools. Growing the virtual disk does not expand the filesystem, and shrinking is unavailable.

![Disk-growth review with separate guest filesystem step](images/workflows/disk-growth.png)

If interrupted disk growth reports changed files or an older recovery journal, keep the VM shut down and preserve its complete folder. Automatic recovery requires recorded disk identity and content checks. Have the journal and recovery images reviewed, or use a separately verified backup, before making manual changes.

## Protect and recover

Open a stopped VM's **Backups** page to create a verified independent backup in a new private folder outside managed VM storage. Backups can contain guest credentials and TPM keys. Keep another copy on a separate device and test restoration. Detach independent resources when the backup workflow requires it.

![Verified offline backup with manager-open schedule controls](images/workflows/backup-verified.png)

On the same page, set the offline backup interval and retained recovery-point count. The default local schedule storage is `~/Backups/VirtuFold/Scheduled` on the manager host. Schedules run only while the manager is open; overdue work is checked after restart. Running, missing or unresolved guests are skipped with a visible reason. This is not an operating-system background backup service.

Refresh schedules to inspect the last attempt and the displayed recovery-point folders. Retention removes only verified points owned by that schedule; disabling a schedule retains its points. Local scheduled copies do not protect against loss of the host disk. Backup folders can contain guest data, provisioning private keys and firmware/TPM state; keep them private. The bundle format does not encrypt their contents.

To recover, choose **Virtual Machines → Restore backup**, enter a complete recovery-point folder, and verify it. Review the original VM identity and network dependencies before restoring. Restore refuses an existing identity or name rather than overwriting a VM. Verification checks integrity; compatible runtime and original network dependencies are still required. Review the restored stopped VM before starting it.

![Restore review refusing an identity that already exists](images/workflows/restore-review.png)

## Import and export disks

**Virtual Machines → Import** accepts supported standalone VDI, VHD/VHDX, self-contained VMDK, QCOW2 and raw disks, supported BIOS `.vbox` definitions, and a restricted local OVF 1 definition with one supported disk. Review the source file and destination before copying. Source definitions supply CPU, memory and controller settings during import; inspect the definition when reviewing those values. Keep the source guest shut down throughout.

OVF support is deliberately restricted: unsupported appliance extensions, firmware/TPM settings, encryption, backing/checkpoint chains and unsafe referenced paths are refused. OVA archives and general multi-disk OVF appliances are unsupported. Consolidate or export a supported standalone disk using the source virtualization tool when needed; retain the original.

Open a stopped VM's **Disks** page to export its system disk as QCOW2 or raw to a new absolute path outside managed VM storage. The export is compared with its source before publication and never replaces an existing file. It excludes VM configuration, firmware, TPM state, additional disks and snapshots. Use a full VM backup for recovery, and retain encryption recovery keys separately.

## Enter text in the guest console

Where available, the console text-entry control sends supported text as keyboard input to the focused guest. Select the intended guest field before sending and review the text. This is not clipboard synchronization or file transfer; guest keyboard layout and supported characters affect the result. Avoid sending secrets into an unverified console or field.

## Product scope and platform limits

VirtuFold focuses on VM lifecycle operations and their supporting networks, disks, images and automation.

These workflows do not establish signed-installer, hardware-acceleration or real-host reboot qualification. Check platform prerequisites and release notes for the package you install. Existing illustrated guides may show earlier controls.
