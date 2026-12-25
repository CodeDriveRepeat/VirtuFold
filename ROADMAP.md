# VirtuFold roadmap

VirtuFold is a cloud-style workspace for virtual machines on your computer. Its roadmap follows the VM lifecycle: prepare images, create or import, configure, run and connect, protect and recover, then automate. Networks, disks and images support those VMs.

This page describes planned work and areas under consideration, not delivered features or release commitments. See [current features](docs/features.md) for available behavior and [product scope](docs/product-scope.md) for the boundary with Hearthplane.

## First: qualify a stable VM workspace

- Finish native installer, upgrade, rollback and relaunch qualification without losing guest data or replacing files used by live guests.
- Complete supported Windows 11/WHPX host-restart and installed-guest testing, including firmware and TPM preservation; complete Linux KVM and default-libvirt installed-guest workflows.
- Expand interrupted-operation and reboot recovery evidence. Software-emulated firmware fixtures and process termination tests do not establish hardware acceleration, active-guest recovery or power-loss safety.
- Publish signed release artifacts only after qualification of the final packages. Qualify macOS separately, including signing, notarization and its update workflow, before including it in a stable platform claim.

Published downloads remain beta. Qualification work on a development branch is not a capability of an already published installer.

## Next: make the VM lifecycle easier

- Improve the VM creation/import review, installation progress, actionable diagnostics and the path back to a running guest's console.
- Broaden VM import to OVA/OVF, VMware/Hyper-V configuration and source checkpoint chains, with clear compatibility and data-preservation checks.
- Add disk resizing, cloning and supported live device attachment.
- Improve VM network diagnostics, host bridge preparation and routing between VM subnets.
- Expand guest tools, remote desktop options, OS installer choices and guest OS information.
- Broaden Windows 11 host/runtime qualification; investigate native ARM guests and acceleration on Apple Silicon.

## Then: protect and automate VM environments

- Explore live snapshots, scheduled backups, remote backup destinations and coordinated recovery of groups of VMs.
- Improve VM recovery-point inspection, restore review and verification of restored guest data.
- Expand reproducible OpenTofu VM examples with their required disks, NICs and networks, and guest-readiness checks.

These improvements must retain explicit prerequisites and backend/platform limits. Planned recovery features do not replace separate backups today.

## Hearthplane owns the broader cloud platform

Managed databases, containers, Kubernetes lifecycle, App Services, application/stack catalogs, registries, platform secrets and identities, and standalone storage services belong to [Hearthplane](https://github.com/CodeDriveRepeat/Hearthplane). They are outside VirtuFold's roadmap.

The products may both manage VMs and use familiar cloud-style interaction patterns. This does not imply shared state, an integration, automatic resource transfer or feature parity. See the [scope rules](docs/product-scope.md) before proposing new features.
