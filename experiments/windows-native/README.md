# Native backend research (R10–R15)

> Research procedure, not the active backend. Windows/macOS candidates use direct QEMU, not native HCS/HCN. The [selected-file upstream review](../../docs/research/v0.2/licensing-review-2026-12-20.md) is complete for its recorded scope; it did not select an implementation for reuse or qualify a Windows target. See [current documentation status](../../docs/README.md) for later evidence and open gates.

Run Probe-Host.ps1 on disposable Windows 11 Home and Pro Intel/AMD hosts, first as standard user, then elevated only for read-only feature queries if needed. Save JSON locally; redact host-specific information before sharing. DLL/service presence is not proof of support. No tests executed here.
## Stage 2
Use documented HcsEnumerateComputeSystems and HcnEnumerateNetworks APIs in a separately reviewed native harness; record HRESULT, access context and OS build, redact returned identifiers. Do not modify existing WSL/Docker systems. Only after review, create a uniquely named disposable HCS VM using documented supported configuration and licensed guest media; prove start/stop/delete and cleanup, no edition bypass. HCN endpoint integration with QEMU requires a documented supported attachment mechanism; do not assume HCN alone supplies it.
## R12–R15
Compare pinned direct QEMU baseline with balloon/free-page reporting; record host committed memory, guest workload latency and reclaim behavior. Evaluate authenticated virtio-serial versus Hyper-V sockets; GPU-P/WSLg research only. Audit exact upstream revisions and file licenses before reuse. No production changes or qualification.
