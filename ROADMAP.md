# Roadmap to production readiness

Production implementation and release remain gated by the v0.2 approval and evidence requirements in `docs/specifications/v0.2/009-release-gates.md`. The Linux preview is an isolated prototype and does not qualify a production feature.

## G0 — Review and approve the specification (BLOCKED)

- [ ] Independent architecture, security, QA and compliance reviews of v0.2.
- [ ] Resolve findings or record an accountable owner, rationale and review date.
- [ ] Owner approves the versioned specification and confirms the nonwaivable safety gates.
- [ ] Verify requirement, acceptance and test-case traceability before implementation.

## G1 — Prove Windows feasibility (NOT STARTED)

- [ ] Pin the QEMU build and record provenance, license and dependency evidence.
- [ ] Complete native Windows 11 Home/Pro × Intel/AMD feasibility with Secure Boot, Memory Integrity and WSL2 coexistence recorded.
- [ ] Prove WHPX initialization, safe QEMU process ownership, authenticated local IPC and default network isolation in disposable guests.
- [ ] Demonstrate failure without silent TCG fallback or host security downgrade.

## G2 — Implement and qualify the P0 prototype (BLOCKED BY G0/G1)

- [ ] Build the reviewed Windows-first service, typed QMP boundary, durable VM inventory and lifecycle flow.
- [ ] Complete every applicable P0 acceptance and security-negative test with evidence records from `docs/research/v0.2/qa-evidence.md`.
- [ ] Prove service recovery, authorization, guest isolation and data preservation before enabling guest execution.
- [ ] Keep Linux/KVM integration deferred unless separately reviewed and authorized.

## G3 — Prepare a full release (NOT STARTED)

- [ ] Complete P1 acceptance, recovery and upgrade testing on the supported Windows matrix.
- [ ] Produce signed artifacts and an SBOM; resolve licensing, branding and dependency findings.
- [ ] Complete independent security and compliance review and document rollback/recovery.
- [ ] Obtain explicit release approval. No release or deployment is currently authorized.

## G4 — Qualify later capabilities (DEFERRED)

Snapshots, migration, host sharing, USB, GPU acceleration, disk encryption and other later capabilities need their own design review, threat analysis and qualification evidence before exposure.

## Current evidence and immediate work

The supported browser manager uses real Linux libvirt operations and a direct-QEMU
backend for Windows/macOS. It has no simulated inventory or in-memory VM lifecycle
fallback. The old HTML simulator has been removed; disconnected Tauri and Slint
experiment entry points are retired. Regression mocks remain confined to tests.

The local continuation adds guest supervisors, QMP state observation, explicit
accelerator selection, independent VNets/subnets and conflict-key scheduling.
See `docs/research/v0.2/platform-network-validation-2026-12-20.md` and the current
runtime audit for the exact real-host evidence and remaining acceptance gaps.

The code and test evidence do not satisfy the production gates above. Native
Windows/macOS, protected metadata, firmware/TPM, signing, licensing and complete
fault-injection qualification remain open. Do not substitute a simulator or an
unsupported success message for those missing capabilities.
