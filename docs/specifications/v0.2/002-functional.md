# VYR-SPEC-002: Functional requirements
Version 0.2 | 2026-12-17 | Draft; approval pending

| ID | Priority | Normative requirement | Acceptance criterion |
|---|---|---|---|
| VYR-FR-001 | P0 | SHALL detect host edition, CPU architecture, virtualization and WHPX availability. | On each supported host show actual feature state and actionable remediation; never claim acceleration before initialization. |
| VYR-FR-002 | P0 | SHALL provide guided prerequisite setup with explicit consent for elevation or reboot. | Decline elevation and verify no host change; approve and verify feature state after reboot. |
| VYR-FR-003 | P0 | SHALL create VMs using a wizard with ISO, CPU, RAM, disk and guest profile. | Create Linux and licensed user-supplied Windows guests; reject invalid resources. |
| VYR-FR-004 | P0 | SHALL maintain a persistent VM inventory and editable configuration. | Restart manager and verify inventory and settings persist; reject incompatible running edits. |
| VYR-FR-005 | P0 | SHALL start, pause, resume, gracefully shut down and explicitly force-stop VMs. | Exercise each valid transition and reject invalid transitions; forced stop requires confirmation. |
| VYR-FR-006 | P0 | SHALL provide local graphical console with keyboard and pointer input. | Boot guest and interact; disconnect/reconnect without stopping VM. |
| VYR-FR-007 | P0 | SHALL run headless VMs independently of desktop UI. | Close UI, reconnect and verify same VM process and guest uptime. |
| VYR-FR-008 | P0 | SHALL select WHPX explicitly; expose TCG only as trusted-guest opt-in. | Simulate WHPX failure; verify no automatic TCG launch and show warning. |
| VYR-FR-009 | P0 | SHALL create and attach QCOW2 disks and ISO media. | Create disk, boot guest, persist guest writes and safely eject media. |
| VYR-FR-010 | P0 | SHALL provide isolated and outbound NAT network modes. | Verify isolated guest cannot reach host/LAN/internet by default; NAT reaches permitted destinations only. |
| VYR-FR-011 | P0 | SHALL expose CLI and versioned local API for inventory and lifecycle. | CLI and UI observe identical state and authorization; reject incompatible API version. |
| VYR-FR-012 | P0 | SHALL reconcile process state after service restart or crash. | Kill manager during VM execution; recover inventory without duplicate launch or killing unrelated processes. |
| VYR-FR-013 | P1 | SHALL create, list, restore and delete powered-off snapshots. | Write marker A, snapshot, write B, restore and verify A; interruption preserves recoverable state. |
| VYR-FR-014 | P1 | SHALL clone and export VMs with unique identity. | Clone guest disk and metadata; original remains unchanged and MAC/VM identifiers differ. |
| VYR-FR-015 | P1 | SHALL import VDI, VMDK and VHDX using validated conversion. | Boot representative fixtures for each format; source hashes unchanged; reject malformed or unsupported images. |
| VYR-FR-016 | P1 | SHALL support backup and restoration of powered-off VM configuration, disks and firmware state. | Restore to clean inventory and verify boot and data hashes; include TPM state if enabled. |
| VYR-FR-017 | P0 | SHALL support UEFI and guest Secure Boot with qualified firmware. | Boot signed guest and reject unsigned boot fixture under enabled policy. |
| VYR-FR-018 | P0 | SHALL support virtual TPM 2.0 with protected persistent state. | Guest detects TPM; restart preserves state; clone/restore handles identity explicitly. |
| VYR-FR-019 | P1 | SHALL offer bridged networking and explicit port forwarding. | Verify user-approved rules and cleanup; deny unauthorized host exposure. |
| VYR-FR-020 | P1 | SHALL provide opt-in shared folders and clipboard integration. | Verify bidirectional functionality only when granted; revoke and verify access ceases. |
| VYR-FR-021 | P1 | SHALL provide opt-in USB passthrough with device selection. | Attach supported test device, detach safely, deny unapproved device. |
| VYR-FR-022 | P0 | SHALL provide VM resource monitoring and actionable error messages. | Display measured CPU/RAM/disk metrics and recovery guidance for failed launch. |
| VYR-FR-023 | P0 | SHALL provide GUI-based installation, upgrade and uninstall. | Standard user completes workflow with explicit elevation only where needed; preserve VM data by default. |
| VYR-FR-024 | P2 | SHALL expose live snapshots only after accelerator-specific qualification. | Restore guest memory and disk consistently under WHPX; otherwise capability remains unavailable. |
| VYR-FR-025 | P2 | SHALL expose accelerated 3D only for explicitly trusted guests after qualification. | Verify opt-in and graphics test matrix; default remains disabled. |
| VYR-FR-026 | P2 | SHALL add KVM backend without changing public VM lifecycle semantics. | Run common backend contract tests on Linux; unsupported operations report capability errors. |
| VYR-FR-027 | P0 | SHALL define a supervisor lifetime independent of the UI and recover VM ownership using process creation identity and authenticated endpoint generation. | Crash at each transition; verify adoption or safe Unknown state, no duplicate launch or unrelated process termination. |
| VYR-FR-028 | P0 | SHALL bind idempotency keys to caller, VM, operation and canonical payload; reauthorize retries and serialize mutations. | Replay identical request, reject changed payload, revoked caller and conflicting operation; verify ordered events and cancellation. |
| VYR-FR-029 | P1 | SHALL capture complete disk graph, firmware, TPM and identity manifest for offline snapshot, backup and export. | Interrupt each stage; verify source intact, complete restore and distinct clone identity. |
| VYR-FR-030 | P0 | SHALL provide signed installer bootstrap, dedicated service identity, ACL provisioning and resumable prerequisite setup. | Test declined elevation, reboot resume, failed install rollback and uninstall preserving VM data. |
| VYR-FR-031 | P0 | SHALL provide actionable errors, accessible security consent and beginner/expert navigation. | Complete create/start/stop and recovery using keyboard and screen reader; verify unsafe action consent and no hidden mandatory CLI. |
