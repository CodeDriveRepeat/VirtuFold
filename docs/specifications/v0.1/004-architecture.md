# VYR-SPEC-004: System architecture
Version 0.1 | 2026-12-17 | Draft; approval pending

## Components and trust boundaries
Desktop (Tauri/React) and CLI -> authenticated versioned local IPC -> Rust management service -> typed backend adapter -> private QMP -> separate restricted QEMU process. SQLCipher-encrypted SQLite metadata is owned by the service; disk images and firmware state are stored in per-VM directories. A narrowly scoped elevated broker handles only approved host feature/network operations. No arbitrary shell or QEMU arguments. Windows named pipes require explicit ACLs and remote rejection; QMP transport must be validated on Windows before selection. KVM adapter deferred.

## Interfaces
Backend contract: probe, capabilities, validate, create, start, pause, resume, shutdown, stop, query, subscribe, snapshot, restore. Return typed unsupported/denied/conflict/timeout errors; negotiate QMP capabilities and pin supported machine types. Public API carries request ID, API version, VM ID, operation and validated parameters; caller identity comes from OS transport, never payload. Mutating requests serialized per VM and idempotency keys persisted for retries.

## Lifecycle
Defined -> Starting -> Running <-> Paused -> Stopping -> Stopped. Failed and Unknown states require reconciliation; no destructive actions from Unknown. Track process identity including creation time, QMP identity and generation; never trust PID alone. Journal intent before side effects; commit observed result; reconcile on restart. Snapshot/backup/import require stopped state and exclusive disk locks in v0.1. Stage outputs, verify, atomically publish metadata; retain originals until verified. No live-state promise.

## Storage and networking
SQLCipher transactions for metadata; filesystem changes use durable operation journal and recovery, not assumed atomic with DB. Reject untrusted backing chains and reparse-point escapes. Default isolated network means no external or host reachability; NAT opt-in, bridged/forwarding separately approved. Validate Windows isolation mechanism before release. Guest console separate from QMP; no public listeners by default.

## Decisions pending
Stable QEMU version, Windows process sandbox/Job Object compatibility, QMP transport, firmware/TPM implementation, network backend, signing and installer strategy. Do not disable security to solve compatibility. See SEC requirements and research #1/#2/#3/#9.

## Encrypted metadata
Use SQLCipher Community Edition through rusqlite, subject to Windows build and dependency validation. Generate random 256-bit keys; Windows DPAPI protection bound to the service identity, with Linux key storage evaluated separately. No plaintext fallback. Protect WAL, journals, temporary files and backups; design key rotation and recovery before implementation. Separate encryption controls required for VM disks and TPM state.
