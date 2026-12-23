# VM imports and powered-off snapshots: first increment

## Source and licensing decision

VirtualBox reference: our preservation fork, CodeDriveRepeat/virtualbox,
revision `9bdaee97765206d907d6cc9268161ea33eeee003`:

- [Settings reader](https://github.com/CodeDriveRepeat/virtualbox/blob/9bdaee97765206d907d6cc9268161ea33eeee003/src/VBox/Main/xml/Settings.cpp)
- [Settings schema](https://github.com/CodeDriveRepeat/virtualbox/blob/9bdaee97765206d907d6cc9268161ea33eeee003/src/VBox/Main/xml/VirtualBox-settings.xsd)
- [Snapshot command](https://github.com/CodeDriveRepeat/virtualbox/blob/9bdaee97765206d907d6cc9268161ea33eeee003/src/VBox/Frontends/VBoxManage/VBoxManageSnapshot.cpp)

Those files are GPL-3.0-only. This increment implements interoperable settings
reading independently; it does not copy, translate, link or bundle their source.
The C++ importer and snapshot implementation depend on VirtualBox's runtime/object
model and do not implement QEMU storage operations. Keep our fork as a reference
under its original license. A future runtime integration/source transplant needs
its own licensing decision.

Production XML parsing uses @xmldom/xmldom 0.9.12 (MIT), pinned in package-lock,
included in Windows/Linux/macOS packaging and generated third-party notices.
DTD/entity declarations and XML over 1 MiB are rejected. QEMU conversion stays a
separate process; existing runtime distribution obligations are unchanged.

## Available behavior

Virtual machines → Import creates an independent stopped VM, never registers,
rewrites or deletes the source. The source must stay shut down throughout import.
Source disk size/modification time is rechecked after conversion. Direct imports
start disconnected; libvirt imports require an explicit active network.

- VirtualBox: .vbox with one standalone VDI, BIOS, IDE or SATA; CPU and memory
  come from the definition. IDE imports require the direct backend.
- Disk imports: standalone VDI, VHD/VHDX (Hyper-V), monolithic VMDK (VMware).
  CPU, memory, controller and firmware are chosen explicitly.
- Direct QEMU supports BIOS or fresh UEFI variables. Libvirt imports support BIOS
  with SATA or VirtIO. Guest driver/boot repair may be needed.
- Not supported yet: OVA/OVF, .vmx/.vmcx configuration, multiple source disks,
  split VMDK extents, checkpoint/differencing chains, saved execution state,
  encrypted disk containers, or TPM/NVRAM/Secure Boot state migration.
  Unsupported forms fail rather than silently dropping source state.

Snapshots support create/list/restore/delete while powered off, without RAM:

- Direct QEMU copies all VM-owned files, including detached owned data disks,
  installer, configuration, firmware and native/swtpm state. File cloning is
  requested where supported, with ordinary-copy fallback. Independent disks/NICs
  must first be detached because their ownership/lifetimes are separate.
- Restore stages a full copy, journals the directory swap and reserves running.lock.
  Interrupted swaps surface as unknown/recovery-required, blocking startup.
- Libvirt uses native atomic snapshots for one owned BIOS disk, excluding TPM and
  NVRAM configurations. Snapshot deletion uses libvirt. Other storage references
  still block changes; ordinary disk/VM deletion still rejects snapshot references.
- Restore requires confirmation and replaces current state. Snapshots consume host
  storage and do not replace off-host backups. Direct VM deletion deletes its
  snapshots, as stated in the deletion confirmation.

## Verification and limits

- Executed real qemu-img conversions for all four format families, disk-content
  comparisons and original-file preservation; XML/source-lock rejection checks.
- Executed direct backend import/snapshot/mutate-disk/restore/compare/delete with a
  disposable synthetic VM; no guest OS was booted.
- Filesystem tests restore firmware and both TPM-state layouts with disks, reject
  busy ownership, independent devices, links, invalid IDs and restore journals.
  Synthetic TPM files do not establish real TPM guest acceptance.
- Libvirt ownership/command tests use mocks. Live qemu:///session qualification was
  attempted but domain definition failed: libvirt could not execute
  /usr/bin/qemu-system-x86_64 (Operation not permitted). Host policy was unchanged.
- Playwright UI tests explicitly label mocked APIs. They check validation,
  navigation, snapshot actions and confirmation, not full-stack guest migration.
- Native Windows/macOS installers and real guest boot/recovery remain unqualified.
  The macOS staging fixture requires pinned Node 26.15.1, absent on this host.

## Interrupted direct restore recovery

Stop every manager using the VM. Preserve `.restore-<uuid>.json`, the VM folder and
its journal's staging/recovery folders. Verify no QEMU/swtpm process owns the VM.
Choose the complete original recovery directory or complete restored state,
checking identity, disks, firmware and TPM together. Return that complete directory
to the UUID path; remove the journal/stale operation lock only after reconciliation.
Never combine TPM/firmware files from different points in time. Automatic crash
recovery is not implemented in this increment.
