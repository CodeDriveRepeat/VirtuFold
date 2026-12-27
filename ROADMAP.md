# VirtuFold roadmap

VirtuFold is a cloud-style workspace for virtual machines on your computer. Its roadmap follows the VM lifecycle: prepare images, create or import, configure, run and connect, protect and recover, then automate. Networks, disks and images support those VMs.

This page describes planned work and areas under consideration, not delivered features or release commitments. See [current features](docs/features.md) for available behavior and [product scope](docs/product-scope.md) for the boundary with Hearthplane.

## Current priority: single-host virtualization parity

The product owner selected **single-host VM management first** on 2026-12-26. Use complete VM lifecycle outcomes and measurable reliability goals while preserving the VM-focused product boundary. The [capability matrix, delivery stages and acceptance gates](docs/engineering/single-host-parity.md) track the remaining work. Full parity or superiority is not yet established; multi-host clusters, live migration, HA and distributed scheduling/storage remain a later decision.

The immediate increment closes slow graceful-shutdown handling and adds provider-managed independent disks, NICs, attachments and ordered VM power. The existing stable qualification gates below remain mandatory. Subsequent stages cover portability/templates, guest/device operations, local storage/network policy, online protection and observability.

## Available in current source builds

The [VM lifecycle guide](docs/user/vm-operations.md) covers host/network diagnostics, reviewed automated Ubuntu provisioning, restricted stopped-BIOS cloning and disk growth, manager-open scheduled offline backups, restricted OVF 1/standalone disk import and verified system-disk export. These controls retain backend and profile limits; they are not a claim about earlier published installers.

## First: qualify a stable VM workspace

The [stable release checklist](docs/release/stable-readiness.md) tracks the exact
reviewed source, completed regression evidence and remaining acceptance gates.
Work proceeds in this order:

1. Qualify real installed guests on Windows 11/WHPX and Ubuntu/KVM with both
   default system-libvirt and direct QEMU.
2. Verify manager relaunch, real host restart, upgrade/rollback and offline
   backup/restore with guest data, UUIDs, NICs, firmware and TPM preserved.
   Exercise guided provisioning, restricted cloning/growth, export and scheduled
   backups on those hosts, including interrupted-operation recovery.
3. Verify native Windows state permissions and actual Linux guest networking
   and isolation. Software fixtures cover only their recorded boundaries.
4. Produce publisher-signed installers and authenticated manifests, then repeat
   package and guest-recovery acceptance against the final distributed bytes.
5. Qualify macOS separately, including signing/notarization and its supported
   update path, before including it in a stable platform claim.

Published downloads remain beta. Source-level recovery and Windows path fixes
are merged; real installed-guest, hardware-acceleration and final-package
qualification is still required. Active-guest power-loss recovery and downgrade
to the older unguarded Linux package remain unqualified. Broader cloud services
are outside these release gates.

## Next: make the VM lifecycle easier

- Improve the VM creation/import review, installation progress, actionable diagnostics and the path back to a running guest's console.
- Expand beyond restricted single-disk OVF 1 import to reviewed OVA/multi-disk OVF, additional VM definitions and source checkpoint chains, with clear compatibility and data-preservation checks.
- Extend disk growth and cloning beyond the current stopped, single-system-disk BIOS scope; investigate supported live device attachment.
- Improve VM network diagnostics, host bridge preparation and routing between VM subnets.
- Expand guest tools, remote desktop options, OS installer choices and guest OS information.
- Broaden Windows 11 host/runtime qualification; investigate native ARM guests and acceleration on Apple Silicon.

## Then: protect and automate VM environments

- Expand manager-open offline backup schedules toward qualified background scheduling, remote backup destinations and coordinated recovery of groups of VMs; explore live snapshots.
- Improve VM recovery-point inspection, restore review and verification of restored guest data.
- Expand reproducible OpenTofu VM examples with their required disks, NICs and networks, and guest-readiness checks.

These improvements must retain explicit prerequisites and backend/platform limits. Planned recovery features do not replace separate backups today.

## Hearthplane owns the broader cloud platform

Managed databases, containers, Kubernetes lifecycle, App Services, application/stack catalogs, registries, platform secrets and identities, and standalone storage services belong to [Hearthplane](https://github.com/CodeDriveRepeat/Hearthplane). They are outside VirtuFold's roadmap.

The products may both manage VMs and use familiar cloud-style interaction patterns. This does not imply shared state, an integration, automatic resource transfer or feature parity. See the [scope rules](docs/product-scope.md) before proposing new features.
