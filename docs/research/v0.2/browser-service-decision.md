# Browser service and backend contract

Date: 2026-12-20. Status: implemented for the local prototype; production approval
and native platform qualification remain pending.

Keep the React browser interface and the ordinary-user Node management service.
Keep Linux libvirt and the Windows/macOS direct-QEMU adapter. The separate Tauri
and Slint experiments remain experiments. This follows the architecture review's
recommendation to improve the existing system without a rewrite.

## Contract and ownership

`apps/desktop/scripts/capabilities.json` defines schema version 1 for both
adapters. Inventory returns that backend's supported operations, connectivity
selection, accelerator selection, console/reset semantics, storage description
and supported guest profiles. The service and adapters enforce the operation
lists. The UI consumes those same capabilities; it fails closed when inventory
has no recognized contract. Capabilities describe implemented operations, while
accelerator probes and resource inventory describe current availability.

VMs and libvirt networks use their UUIDs. The VM wizard submits a network UUID,
which the backend checks against active networks and resolves during creation.
Existing CLI callers can still select an explicit network name. Missing network
selection fails instead of choosing `default`. Direct QEMU connection modes are
choices rather than shared resources; inventory keeps them separate.

Mutating responses retain their legacy payload fields and add an `outcome`:
`succeeded`, `pending`, `unsupported`, `conflict`, `denied`, `timeout`, or `failed`.
Power request acceptance is `pending`; guest state must still be observed.
Unsupported, conflicting, denied and timed-out requests use HTTP 405, 409, 403
and 504 respectively. Other failures use HTTP 500. Existing `error` text remains
available. Supervisor replies preserve typed failures through the local session.

## Scheduling and data preservation

Each VM has one conflict key. Provisioning, network/storage changes and removal
also reserve the shared resources key. Operations reserve all their keys when
queued and wait only for earlier operations sharing those keys. A VM attachment
reserves resources and its target VM, preventing a concurrent start. Removal and
ISO eject reserve the target VM and resources. Temporary VM removal uses the
same VM key as the power API.

An ISO import holds the resources key while it validates, allocates, uploads and
defines the new guest. Power actions for other VMs use their own keys and can
complete during the upload. Shared resource changes stay serialized with imports;
existing ownership, stopped-state and reference checks remain in place. The UI
tracks imports and each VM separately, so another power action neither disables
unrelated VM controls nor cancels the import request. Leaving the page cancels
browser polling; it does not promise cancellation of a server mutation.

The resource key is deliberately conservative: independent storage/network
changes still serialize. Per-resource parallelism can follow evidence that all
cross-resource references are covered. Other programs changing libvirt resources
do not participate in this service's queue; identity/reference checks remain
necessary.

## Original acceptance requirements

The v0.2 specification's production safety requirements remain applicable.
Prototype JSON metadata is a documented deviation from SQLCipher and protected
key storage, and is a production blocker. Versioned authenticated IPC,
idempotency persistence, Windows process confinement, native transport ownership,
signed artifacts, provenance, licensing and upgrade/recovery evidence still need
their specified qualification. The local browser contract alone does not meet
those production requirements.

Only the Linux BIOS guest profile is currently offered. Explicit Windows 11
profile requests are rejected before host allocation. The UI disables that
profile until UEFI, Secure Boot and TPM support are implemented and qualified.
This validates the declared profile; it does not identify the operating system
inside arbitrary ISO files. No guest-requirement bypass is implemented.

Windows Home WHPX available/unavailable tests, native macOS HVF tests and clean
packaged installation acceptance remain release blockers. The Windows host
installer and supported Windows 11 guest installation require separate evidence.
Linux live subnet traffic/isolation and exhaustive crash injection at provisioning
and removal boundaries remain unqualified. Cloud connectors remain deferred.

See [the validation record](platform-network-validation-2026-12-20.md) for the
checks performed and their limits. No release or deployment is authorized here.
