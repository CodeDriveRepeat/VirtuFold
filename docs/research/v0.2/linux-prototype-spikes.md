# Historical preview record

The disconnected Tauri and Slint entry points described below were retired on
2026-12-20. Their source records are historical. The supported browser manager
uses real libvirt/QEMU operations; see [its runtime audit](real-runtime-audit-2026-12-20.md).

# Linux preview spike record (2026-12-18)

## Boundary

This work is an isolated, user-requested preview scaffold. It is not approval of the v0.2 draft specification or a production implementation. VM lifecycle remains simulated. `probe_capabilities` performs only filesystem metadata checks for `/dev/kvm` and QEMU executable names on `PATH`; it does not open the device, execute programs, inspect VM registries, connect to QMP, or change host state. The QMP prototype serializes a small allowlist of query command names; there is no transport or endpoint discovery.

## SQLCipher integration research

The v0.2 architecture selects SQLCipher Community Edition through rusqlite, subject to pinning, build, license, and crypto dependency review. Required experiments remain wrong/missing keys, stock SQLite rejection, tampered pages, WAL/journal/temp leakage, interruption during rotation, encrypted backups, and authorized recovery. No database or key handling is implemented in this UI preview. Enabling rusqlite before choosing and auditing an exact SQLCipher build would imply encryption guarantees this scaffold cannot provide. Keep this as a tracked spike under the existing G0a/G0b gates; no plaintext fallback is acceptable.

## Status

QEMU/KVM capability detection and QMP serialization are preparatory only. SQLCipher is research only. None of these items constitutes feasibility, qualification, or production readiness evidence.

## Read-only inventory smoke test (2026-12-19)

Added an explicit native preview action that runs fixed `/usr/bin/virsh` queries against `qemu:///system`: `list --all --name`, followed by `domstate` for each returned name. No shell is used, no user-provided command or argument is accepted, and the feature exposes no lifecycle or console actions. The integration test passed against the local host and returned 18 domain summaries. It checked nonempty names and states; it did not inspect disks, guest contents, or change VM state. The browser-only fallback reports that live inventory is native-only. Existing simulated cards remain separate.
