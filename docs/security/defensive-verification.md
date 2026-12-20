# Defensive security verification

This follows the alpha security engineering review in `alpha-review.md`. Scope
is bounded regression verification using synthetic socket records and an isolated
HTTP server on loopback port 1444. No offensive probing, alternate-user process,
real resource creation/deletion, VM lifecycle action, or security setting change
was performed. No production code was modified for these checks.

## Executed results

Command (Node 22.24.0): `node --test tests/security.test.mjs` from `apps/desktop`.
**3 tests passed, 0 failed, 0 skipped.** The dedicated server was stopped afterward.

- Synthetic socket records require the exact client-side loopback endpoint pair,
  established connection state, and matching numeric UID. Wrong UID, reversed
  endpoints, other address, wrong port, listener state, malformed and empty
  records are rejected. Nonloopback and incomplete socket objects are rejected.
- The live isolated server serves the built UI with `X-Frame-Options: DENY`, CSP
  `frame-ancestors 'none'` / `object-src 'none'`, and same-origin resource policy.
- Session requests with foreign Origin or cross-site/same-site/none fetch metadata
  are rejected. Mutation routes for host disks, temporary resources, persistent
  VMs, and temporary VMs reject missing/wrong tokens or missing Origin.
- The static file path containment check rejects a synthetic outside-root path.
  A nonexistent resource UUID is refused as unowned; no host deletion is reached.

## Limits and remaining gates

These checks verify expected defensive behavior, not a security certification or
full red-team exercise. Same-UID processes are trusted by the current boundary.
The UID parser's cross-user behavior is tested with synthetic fixtures, not a
second real OS account. Windows/macOS are not qualified by the Linux peer check.
No stress, concurrency, restart recovery, guest isolation, browser CSP rendering,
or dependency advisory/license review was performed here.

Network ownership and storage dependency changes are covered separately by the
implementing engineer's tests. This document does not declare H2/H3 or other
alpha-review findings closed. In particular, deletion recovery, temporary
ownership persistence, file validation/use separation and external-client races
remain subject to that review's acceptance requirements.

## Follow-up checks

The Linux service checks the client socket UID for all API requests, refuses
root startup and requires same-origin mutations. Processes running as the same
desktop user are trusted. The network manager now checks a private registry,
UUID, name and libvirt marker together. The storage guard checks active and
inactive domains, snapshots and backing paths in active libvirt pools.

Run `/usr/bin/python3 tests/host_checks.py` from apps/desktop. Both fixture
tests passed, including foreign network ownership, backing file, inactive
domain and snapshot cases. Repeated Chromium tests passed live network
creation and removal and data disk attach, refusal, detach and deletion.
The guard cannot discover arbitrary out-of-pool overlays, external tools
racing the check or inactive pool dependencies. Keep managed storage
exclusive to this application. This is a scoped defensive review.
