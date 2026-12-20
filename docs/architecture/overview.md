# Current architecture and proposed target

Reviewed 2026-12-20. See [documentation status](../README.md) for evidence and release boundaries.

## Implemented candidate

React browser UI → ordinary-user Node HTTP service on loopback port 1422 → Linux system libvirt/QEMU/KVM, or direct QEMU/QMP on Windows/macOS. Inventory and mutations use the real backend; errors are not replaced with simulated machines. Backend capabilities govern visible operations. Linux enforces same-user local peer checks; native packages use a per-launch browser key and session authorization. These different boundaries still require their own platform/security qualification.

Persistent VM records track owned definitions and volumes. A direct-QEMU supervisor keeps guests alive across manager restarts; reconciliation queries current QMP state. Unknown ownership blocks conflicting/destructive actions. ISO provisioning serializes shared resources while unrelated VM power operations remain available. Linux VNets/subnets use separate libvirt networks; independent data disks require stopped-guest attachment/detachment. Temporary test resources have session ownership limits documented in the manuals.

Linux libvirt uses KVM without a UI accelerator selector. The Windows/macOS direct backend requires explicit selection after successful initialization: WHPX on compatible Windows x64, HVF for compatible Intel macOS/x86 guests, or TCG software emulation. There is no automatic fallback. Native candidate builds and smoke checks do not qualify Windows Home/Pro or macOS installation/trust.

## Proposed architecture retained for traceability

The original design proposed Rust/Tauri, an authenticated local Rust service and a typed QMP client. That remains a design target, not the implemented service above. Disconnected Tauri/Slint executables and the HTML simulator are retired. SQLCipher, guest UEFI/TPM, snapshots, migration and other deferred capabilities require their own approved implementation and acceptance. No custom hypervisor driver or container subsystem is implemented by this candidate.
