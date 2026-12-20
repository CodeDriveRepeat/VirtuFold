# VYR-SPEC-003: Nonfunctional requirements
Version 0.2 | 2026-12-17 | Draft; approval pending

Numeric targets are proposed engineering budgets, not measured results; approve reference hardware and methodology before qualification.

| ID | Priority | Normative requirement | Acceptance criterion |
|---|---|---|---|
| VYR-NFR-001 | P0 | SHALL support Windows 11 Home and Pro x64 on Intel and AMD without disabling host security. | Pass native four-cell matrix with Secure Boot and Memory Integrity enabled; record builds and WSL2 coexistence. |
| VYR-NFR-002 | P0 | SHALL operate offline with no mandatory account, telemetry, subscription or feature paywall. | Block internet and exercise all local P0 operations; inspect network logs. |
| VYR-NFR-003 | P0 | SHALL use Rust for management logic and upstream QEMU as a separate process. | Review dependency graph and process boundary; document and review any unsafe Rust. |
| VYR-NFR-004 | P0 | SHALL measure management overhead against identical direct QEMU baseline. | Proposed target: median guest benchmark degradation <=5%; five paired runs, same host/config; report variance. |
| VYR-NFR-005 | P0 | SHALL keep management UI responsive during VM operations. | Proposed target: p95 local inventory response <=250 ms for 20 VMs on reference host; publish host and workload. |
| VYR-NFR-006 | P0 | SHALL preserve inventory and disk consistency across interrupted operations. | Inject interruption at each persistence boundary; no silent loss or duplicate VM ownership. |
| VYR-NFR-007 | P0 | SHALL support keyboard-only navigation and accessible control names. | Complete create/start/stop workflow without mouse; screen-reader inspection and WCAG 2.2 AA applicable checks. |
| VYR-NFR-008 | P0 | SHALL provide structured local diagnostics without secrets. | Inspect logs for tokens, guest clipboard, keys and sensitive paths; export redacted diagnostic bundle. |
| VYR-NFR-009 | P0 | SHALL pin and inventory shipped dependencies and firmware. | Generate SBOM, hashes, notices and source obligations for exact artifacts; fail release on missing provenance. |
| VYR-NFR-010 | P0 | SHALL maintain reproducible test evidence and versioned interfaces. | Record commit, OS, QEMU version, test inputs, outcomes and artifacts; API compatibility tests pass. |
| VYR-NFR-011 | P1 | SHALL measure idle manager resource consumption. | Proposed target: <=300 MiB combined private working set excluding guest/QEMU processes after 5 minutes idle; report method. |
| VYR-NFR-012 | P0 | SHALL support safe rollback of management updates. | Interrupt upgrade and verify previous executable and compatible metadata recover without guest data loss. |
| VYR-NFR-013 | P0 | SHALL benchmark SQLCipher overhead against identical SQLite workload. | Report paired latency, throughput and memory results; meet approved inventory responsiveness budget. |
| VYR-NFR-014 | P0 | SHALL pin SQLCipher and rusqlite versions and support tested schema and cipher migrations. | Upgrade representative encrypted fixture, verify data and rollback recovery; reject incompatible versions safely. |
| VYR-NFR-015 | P0 | SHALL establish reviewed UX design system and prototype before frontend implementation. | Review three visual concepts, selected high-fidelity flows, light/dark tokens and usability evidence. |
| VYR-NFR-016 | P0 | SHALL maintain machine-checkable child test coverage for every acceptance clause. | Reject missing cases, duplicate IDs, invalid evidence and unsupported PASS claims. |
| VYR-NFR-017 | P0 | SHALL use reproducible reference hosts and paired benchmark workloads. | Record hardware, builds, cold/warm runs, CPU/disk/network, p95 sample counts, variance, SQLCipher startup and rotation. |
