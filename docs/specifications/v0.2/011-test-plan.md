# VYR-SPEC-011: Child test plan
Version 0.2 draft. Evidence: case ID, parent, commit, environment, fixture hash, command, expected/actual, status, artifact hash, reviewer. PASS requires actual evidence. Expand compound acceptance clauses before execution; negative fixtures below are preliminary. Native Home/Pro Intel/AMD, VBS, WSL2; fault injection at journal and rotation boundaries.

| Child ID | Parent | Case | Status |
|---|---|---|---|
| T-FR-001-01 | T-FR-001 | On each supported host show actual feature state and actionable remediation; never claim acceleration before initialization. | NOT RUN |
| T-FR-001-02 | T-FR-001 | Exercise applicable invalid input, denial or failure for SHALL detect host edition, CPU architecture, virtualization and WHPX availability.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-002-01 | T-FR-002 | Decline elevation and verify no host change; approve and verify feature state after reboot. | NOT RUN |
| T-FR-002-02 | T-FR-002 | Exercise applicable invalid input, denial or failure for SHALL provide guided prerequisite setup with explicit consent for elevation or reboot.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-003-01 | T-FR-003 | Create Linux and licensed user-supplied Windows guests; reject invalid resources. | NOT RUN |
| T-FR-003-02 | T-FR-003 | Exercise applicable invalid input, denial or failure for SHALL create VMs using a wizard with ISO, CPU, RAM, disk and guest profile.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-004-01 | T-FR-004 | Restart manager and verify inventory and settings persist; reject incompatible running edits. | NOT RUN |
| T-FR-004-02 | T-FR-004 | Exercise applicable invalid input, denial or failure for SHALL maintain a persistent VM inventory and editable configuration.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-005-01 | T-FR-005 | Exercise each valid transition and reject invalid transitions; forced stop requires confirmation. | NOT RUN |
| T-FR-005-02 | T-FR-005 | Exercise applicable invalid input, denial or failure for SHALL start, pause, resume, gracefully shut down and explicitly force-stop VMs.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-006-01 | T-FR-006 | Boot guest and interact; disconnect/reconnect without stopping VM. | NOT RUN |
| T-FR-006-02 | T-FR-006 | Exercise applicable invalid input, denial or failure for SHALL provide local graphical console with keyboard and pointer input.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-007-01 | T-FR-007 | Close UI, reconnect and verify same VM process and guest uptime. | NOT RUN |
| T-FR-007-02 | T-FR-007 | Exercise applicable invalid input, denial or failure for SHALL run headless VMs independently of desktop UI.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-008-01 | T-FR-008 | Simulate WHPX failure; verify no automatic TCG launch and show warning. | NOT RUN |
| T-FR-008-02 | T-FR-008 | Exercise applicable invalid input, denial or failure for SHALL select WHPX explicitly; expose TCG only as trusted-guest opt-in.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-009-01 | T-FR-009 | Create disk, boot guest, persist guest writes and safely eject media. | NOT RUN |
| T-FR-009-02 | T-FR-009 | Exercise applicable invalid input, denial or failure for SHALL create and attach QCOW2 disks and ISO media.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-010-01 | T-FR-010 | Verify isolated guest cannot reach host/LAN/internet by default; NAT reaches permitted destinations only. | NOT RUN |
| T-FR-010-02 | T-FR-010 | Exercise applicable invalid input, denial or failure for SHALL provide isolated and outbound NAT network modes.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-011-01 | T-FR-011 | CLI and UI observe identical state and authorization; reject incompatible API version. | NOT RUN |
| T-FR-011-02 | T-FR-011 | Exercise applicable invalid input, denial or failure for SHALL expose CLI and versioned local API for inventory and lifecycle.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-012-01 | T-FR-012 | Kill manager during VM execution; recover inventory without duplicate launch or killing unrelated processes. | NOT RUN |
| T-FR-012-02 | T-FR-012 | Exercise applicable invalid input, denial or failure for SHALL reconcile process state after service restart or crash.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-013-01 | T-FR-013 | Write marker A, snapshot, write B, restore and verify A; interruption preserves recoverable state. | NOT RUN |
| T-FR-013-02 | T-FR-013 | Exercise applicable invalid input, denial or failure for SHALL create, list, restore and delete powered-off snapshots.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-014-01 | T-FR-014 | Clone guest disk and metadata; original remains unchanged and MAC/VM identifiers differ. | NOT RUN |
| T-FR-014-02 | T-FR-014 | Exercise applicable invalid input, denial or failure for SHALL clone and export VMs with unique identity.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-015-01 | T-FR-015 | Boot representative fixtures for each format; source hashes unchanged; reject malformed or unsupported images. | NOT RUN |
| T-FR-015-02 | T-FR-015 | Exercise applicable invalid input, denial or failure for SHALL import VDI, VMDK and VHDX using validated conversion.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-016-01 | T-FR-016 | Restore to clean inventory and verify boot and data hashes; include TPM state if enabled. | NOT RUN |
| T-FR-016-02 | T-FR-016 | Exercise applicable invalid input, denial or failure for SHALL support backup and restoration of powered-off VM configuration, disks and firmware state.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-017-01 | T-FR-017 | Boot signed guest and reject unsigned boot fixture under enabled policy. | NOT RUN |
| T-FR-017-02 | T-FR-017 | Exercise applicable invalid input, denial or failure for SHALL support UEFI and guest Secure Boot with qualified firmware.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-018-01 | T-FR-018 | Guest detects TPM; restart preserves state; clone/restore handles identity explicitly. | NOT RUN |
| T-FR-018-02 | T-FR-018 | Exercise applicable invalid input, denial or failure for SHALL support virtual TPM 2.0 with protected persistent state.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-019-01 | T-FR-019 | Verify user-approved rules and cleanup; deny unauthorized host exposure. | NOT RUN |
| T-FR-019-02 | T-FR-019 | Exercise applicable invalid input, denial or failure for SHALL offer bridged networking and explicit port forwarding.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-020-01 | T-FR-020 | Verify bidirectional functionality only when granted; revoke and verify access ceases. | NOT RUN |
| T-FR-020-02 | T-FR-020 | Exercise applicable invalid input, denial or failure for SHALL provide opt-in shared folders and clipboard integration.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-021-01 | T-FR-021 | Attach supported test device, detach safely, deny unapproved device. | NOT RUN |
| T-FR-021-02 | T-FR-021 | Exercise applicable invalid input, denial or failure for SHALL provide opt-in USB passthrough with device selection.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-022-01 | T-FR-022 | Display measured CPU/RAM/disk metrics and recovery guidance for failed launch. | NOT RUN |
| T-FR-022-02 | T-FR-022 | Exercise applicable invalid input, denial or failure for SHALL provide VM resource monitoring and actionable error messages.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-023-01 | T-FR-023 | Standard user completes workflow with explicit elevation only where needed; preserve VM data by default. | NOT RUN |
| T-FR-023-02 | T-FR-023 | Exercise applicable invalid input, denial or failure for SHALL provide GUI-based installation, upgrade and uninstall.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-024-01 | T-FR-024 | Restore guest memory and disk consistently under WHPX; otherwise capability remains unavailable. | NOT RUN |
| T-FR-024-02 | T-FR-024 | Exercise applicable invalid input, denial or failure for SHALL expose live snapshots only after accelerator-specific qualification.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-025-01 | T-FR-025 | Verify opt-in and graphics test matrix; default remains disabled. | NOT RUN |
| T-FR-025-02 | T-FR-025 | Exercise applicable invalid input, denial or failure for SHALL expose accelerated 3D only for explicitly trusted guests after qualification.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-026-01 | T-FR-026 | Run common backend contract tests on Linux; unsupported operations report capability errors. | NOT RUN |
| T-FR-026-02 | T-FR-026 | Exercise applicable invalid input, denial or failure for SHALL add KVM backend without changing public VM lifecycle semantics.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-027-01 | T-FR-027 | Crash at each transition; verify adoption or safe Unknown state, no duplicate launch or unrelated process termination. | NOT RUN |
| T-FR-027-02 | T-FR-027 | Exercise applicable invalid input, denial or failure for SHALL define a supervisor lifetime independent of the UI and recover VM ownership using process creation identity and authenticated endpoint generation.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-028-01 | T-FR-028 | Replay identical request, reject changed payload, revoked caller and conflicting operation; verify ordered events and cancellation. | NOT RUN |
| T-FR-028-02 | T-FR-028 | Exercise applicable invalid input, denial or failure for SHALL bind idempotency keys to caller, VM, operation and canonical payload; reauthorize retries and serialize mutations.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-029-01 | T-FR-029 | Interrupt each stage; verify source intact, complete restore and distinct clone identity. | NOT RUN |
| T-FR-029-02 | T-FR-029 | Exercise applicable invalid input, denial or failure for SHALL capture complete disk graph, firmware, TPM and identity manifest for offline snapshot, backup and export.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-030-01 | T-FR-030 | Test declined elevation, reboot resume, failed install rollback and uninstall preserving VM data. | NOT RUN |
| T-FR-030-02 | T-FR-030 | Exercise applicable invalid input, denial or failure for SHALL provide signed installer bootstrap, dedicated service identity, ACL provisioning and resumable prerequisite setup.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-FR-031-01 | T-FR-031 | Complete create/start/stop and recovery using keyboard and screen reader; verify unsafe action consent and no hidden mandatory CLI. | NOT RUN |
| T-FR-031-02 | T-FR-031 | Exercise applicable invalid input, denial or failure for SHALL provide actionable errors, accessible security consent and beginner/expert navigation.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-001-01 | T-NFR-001 | Pass native four-cell matrix with Secure Boot and Memory Integrity enabled; record builds and WSL2 coexistence. | NOT RUN |
| T-NFR-001-02 | T-NFR-001 | Exercise applicable invalid input, denial or failure for SHALL support Windows 11 Home and Pro x64 on Intel and AMD without disabling host security.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-002-01 | T-NFR-002 | Block internet and exercise all local P0 operations; inspect network logs. | NOT RUN |
| T-NFR-002-02 | T-NFR-002 | Exercise applicable invalid input, denial or failure for SHALL operate offline with no mandatory account, telemetry, subscription or feature paywall.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-003-01 | T-NFR-003 | Review dependency graph and process boundary; document and review any unsafe Rust. | NOT RUN |
| T-NFR-003-02 | T-NFR-003 | Exercise applicable invalid input, denial or failure for SHALL use Rust for management logic and upstream QEMU as a separate process.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-004-01 | T-NFR-004 | Proposed target: median guest benchmark degradation <=5%; five paired runs, same host/config; report variance. | NOT RUN |
| T-NFR-004-02 | T-NFR-004 | Exercise applicable invalid input, denial or failure for SHALL measure management overhead against identical direct QEMU baseline.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-005-01 | T-NFR-005 | Proposed target: p95 local inventory response <=250 ms for 20 VMs on reference host; publish host and workload. | NOT RUN |
| T-NFR-005-02 | T-NFR-005 | Exercise applicable invalid input, denial or failure for SHALL keep management UI responsive during VM operations.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-006-01 | T-NFR-006 | Inject interruption at each persistence boundary; no silent loss or duplicate VM ownership. | NOT RUN |
| T-NFR-006-02 | T-NFR-006 | Exercise applicable invalid input, denial or failure for SHALL preserve inventory and disk consistency across interrupted operations.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-007-01 | T-NFR-007 | Complete create/start/stop workflow without mouse; screen-reader inspection and WCAG 2.2 AA applicable checks. | NOT RUN |
| T-NFR-007-02 | T-NFR-007 | Exercise applicable invalid input, denial or failure for SHALL support keyboard-only navigation and accessible control names.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-008-01 | T-NFR-008 | Inspect logs for tokens, guest clipboard, keys and sensitive paths; export redacted diagnostic bundle. | NOT RUN |
| T-NFR-008-02 | T-NFR-008 | Exercise applicable invalid input, denial or failure for SHALL provide structured local diagnostics without secrets.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-009-01 | T-NFR-009 | Generate SBOM, hashes, notices and source obligations for exact artifacts; fail release on missing provenance. | NOT RUN |
| T-NFR-009-02 | T-NFR-009 | Exercise applicable invalid input, denial or failure for SHALL pin and inventory shipped dependencies and firmware.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-010-01 | T-NFR-010 | Record commit, OS, QEMU version, test inputs, outcomes and artifacts; API compatibility tests pass. | NOT RUN |
| T-NFR-010-02 | T-NFR-010 | Exercise applicable invalid input, denial or failure for SHALL maintain reproducible test evidence and versioned interfaces.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-011-01 | T-NFR-011 | Proposed target: <=300 MiB combined private working set excluding guest/QEMU processes after 5 minutes idle; report method. | NOT RUN |
| T-NFR-011-02 | T-NFR-011 | Exercise applicable invalid input, denial or failure for SHALL measure idle manager resource consumption.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-012-01 | T-NFR-012 | Interrupt upgrade and verify previous executable and compatible metadata recover without guest data loss. | NOT RUN |
| T-NFR-012-02 | T-NFR-012 | Exercise applicable invalid input, denial or failure for SHALL support safe rollback of management updates.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-013-01 | T-NFR-013 | Report paired latency, throughput and memory results; meet approved inventory responsiveness budget. | NOT RUN |
| T-NFR-013-02 | T-NFR-013 | Exercise applicable invalid input, denial or failure for SHALL benchmark SQLCipher overhead against identical SQLite workload.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-014-01 | T-NFR-014 | Upgrade representative encrypted fixture, verify data and rollback recovery; reject incompatible versions safely. | NOT RUN |
| T-NFR-014-02 | T-NFR-014 | Exercise applicable invalid input, denial or failure for SHALL pin SQLCipher and rusqlite versions and support tested schema and cipher migrations.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-015-01 | T-NFR-015 | Review three visual concepts, selected high-fidelity flows, light/dark tokens and usability evidence. | NOT RUN |
| T-NFR-015-02 | T-NFR-015 | Exercise applicable invalid input, denial or failure for SHALL establish reviewed UX design system and prototype before frontend implementation.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-016-01 | T-NFR-016 | Reject missing cases, duplicate IDs, invalid evidence and unsupported PASS claims. | NOT RUN |
| T-NFR-016-02 | T-NFR-016 | Exercise applicable invalid input, denial or failure for SHALL maintain machine-checkable child test coverage for every acceptance clause.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-NFR-017-01 | T-NFR-017 | Record hardware, builds, cold/warm runs, CPU/disk/network, p95 sample counts, variance, SQLCipher startup and rotation. | NOT RUN |
| T-NFR-017-02 | T-NFR-017 | Exercise applicable invalid input, denial or failure for SHALL use reproducible reference hosts and paired benchmark workloads.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-001-01 | T-SEC-001 | Inspect tokens and deny arbitrary privileged execution; test WHPX compatibility with restricted token. | NOT RUN |
| T-SEC-001-02 | T-SEC-001 | Exercise applicable invalid input, denial or failure for SHALL run UI and VM processes without administrative privileges; isolate privileged broker operations.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-002-01 | T-SEC-002 | Unauthorized local user and remote pipe attempts fail; authorized user succeeds. | NOT RUN |
| T-SEC-002-02 | T-SEC-002 | Exercise applicable invalid input, denial or failure for SHALL authenticate local IPC using OS identity and explicit ACLs; reject remote clients.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-003-01 | T-SEC-003 | Cross-user and cross-VM negative tests deny access including CLI and API. | NOT RUN |
| T-SEC-003-02 | T-SEC-003 | Exercise applicable invalid input, denial or failure for SHALL authorize every VM operation by owner or explicit grant.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-004-01 | T-SEC-004 | External connection and arbitrary QMP/argument injection tests fail. | NOT RUN |
| T-SEC-004-02 | T-SEC-004 | Exercise applicable invalid input, denial or failure for SHALL keep QMP private and restrict commands to typed allowlisted operations.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-005-01 | T-SEC-005 | Reject path escape, junction swap and external backing-file fixtures; source disks unchanged. | NOT RUN |
| T-SEC-005-02 | T-SEC-005 | Exercise applicable invalid input, denial or failure for SHALL constrain host file access and validate canonical paths, reparse points and backing chains.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-006-01 | T-SEC-006 | Resource exhaustion fixture cannot exceed configured enforceable limits; report unsupported enforcement. | NOT RUN |
| T-SEC-006-02 | T-SEC-006 | Exercise applicable invalid input, denial or failure for SHALL enforce per-VM CPU, memory, disk and process limits.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-007-01 | T-SEC-007 | New VM has no host/LAN/internet reachability or shared folders, clipboard, USB; explicit grants required. | NOT RUN |
| T-SEC-007-02 | T-SEC-007 | Exercise applicable invalid input, denial or failure for SHALL default to isolated networking and deny host sharing.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-008-01 | T-SEC-008 | Compare host security state before/after setup; failed WHPX produces no fallback. | NOT RUN |
| T-SEC-008-02 | T-SEC-008 | Exercise applicable invalid input, denial or failure for SHALL never weaken Secure Boot, VBS or Memory Integrity or silently use TCG.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-009-01 | T-SEC-009 | Untrusted profile cannot enable either; explicit warning and consent for trusted profile. | NOT RUN |
| T-SEC-009-02 | T-SEC-009 | Exercise applicable invalid input, denial or failure for SHALL treat TCG and accelerated 3D as trusted-guest-only capabilities.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-010-01 | T-SEC-010 | Unauthorized read denied; no plaintext secrets in logs; recovery procedure tested. | NOT RUN |
| T-SEC-010-02 | T-SEC-010 | Exercise applicable invalid input, denial or failure for SHALL protect secrets, firmware and TPM state using OS access controls and encryption where appropriate.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-011-01 | T-SEC-011 | Alter artifact, signature or version and verify rejection; authorized recovery remains possible. | NOT RUN |
| T-SEC-011-02 | T-SEC-011 | Exercise applicable invalid input, denial or failure for SHALL verify signed release artifacts and updates; reject tampering and rollback attacks.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-012-01 | T-SEC-012 | SBOM and scan attached; no unresolved critical/high release findings without documented approved exception and review date; critical isolation failures nonwaivable. | NOT RUN |
| T-SEC-012-02 | T-SEC-012 | Exercise applicable invalid input, denial or failure for SHALL scan dependencies and define vulnerability remediation and disclosure policy.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-013-01 | T-SEC-013 | Verify audit events for elevation, access denial, device grants and configuration changes; redact secrets. | NOT RUN |
| T-SEC-013-02 | T-SEC-013 | Exercise applicable invalid input, denial or failure for SHALL record security-relevant operations without guest content.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-014-01 | T-SEC-014 | Fuzz parsers and test malformed images, oversized messages and unexpected QMP events; fail safely. | NOT RUN |
| T-SEC-014-02 | T-SEC-014 | Exercise applicable invalid input, denial or failure for SHALL treat imported images and guest-controlled inputs as untrusted.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-015-01 | T-SEC-015 | Verify cipher version, encrypted file cannot be read by stock SQLite, correct key opens database. | NOT RUN |
| T-SEC-015-02 | T-SEC-015 | Exercise applicable invalid input, denial or failure for SHALL use SQLCipher Community Edition for persistent management metadata with AES-256 encryption and authenticated pages.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-016-01 | T-SEC-016 | Unauthorized identity cannot unwrap key; inspect logs and configuration; test Windows DPAPI service identity. | NOT RUN |
| T-SEC-016-02 | T-SEC-016 | Exercise applicable invalid input, denial or failure for SHALL generate random 256-bit database keys and protect them using OS-backed service-identity key storage; never log or persist plaintext keys.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-017-01 | T-SEC-017 | Rotate key, reject old key, restore authorized backup and inject interruption during rotation. | NOT RUN |
| T-SEC-017-02 | T-SEC-017 | Exercise applicable invalid input, denial or failure for SHALL provide recoverable key rotation and disaster recovery without plaintext export.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-018-01 | T-SEC-018 | Inspect backup, WAL, journal and temporary files for plaintext fixture secrets; restore encrypted backup. | NOT RUN |
| T-SEC-018-02 | T-SEC-018 | Exercise applicable invalid input, denial or failure for SHALL encrypt database backups and sensitive temporary artifacts; validate WAL and journal handling.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-019-01 | T-SEC-019 | Inject each condition; no plaintext fallback, overwrite or automatic destructive reset. | NOT RUN |
| T-SEC-019-02 | T-SEC-019 | Exercise applicable invalid input, denial or failure for SHALL fail closed on missing key, wrong key, unavailable cipher or unexpected plaintext database.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-020-01 | T-SEC-020 | Modify encrypted page and verify integrity failure; test recovery and document whole-file rollback threat. | NOT RUN |
| T-SEC-020-02 | T-SEC-020 | Exercise applicable invalid input, denial or failure for SHALL verify database integrity and detect tampering; document replay limitations.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-021-01 | T-SEC-021 | Native negative tests for host path, network, cross-VM and quota escape; unsupported enforcement blocks launch. | NOT RUN |
| T-SEC-021-02 | T-SEC-021 | Exercise applicable invalid input, denial or failure for SHALL prove Windows process, filesystem, network and resource confinement before enabling untrusted guests.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-022-01 | T-SEC-022 | Restore after simulated host loss; reject unauthorized recovery; interrupt rotation and verify old backups remain recoverable. | NOT RUN |
| T-SEC-022-02 | T-SEC-022 | Exercise applicable invalid input, denial or failure for SHALL provide separately protected recovery keys with authorized cross-host recovery and key-version retention.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-023-01 | T-SEC-023 | Reject endpoint squatting, unauthorized console, replay and confused-deputy requests. | NOT RUN |
| T-SEC-023-02 | T-SEC-023 | Exercise applicable invalid input, denial or failure for SHALL authenticate console and broker endpoints and bind privileges to verified caller and VM identity.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-024-01 | T-SEC-024 | Reject unsigned or below-floor versions; recover approved compatible metadata without guest data loss. | NOT RUN |
| T-SEC-024-02 | T-SEC-024 | Exercise applicable invalid input, denial or failure for SHALL allow rollback only through signed recovery policy with minimum security version and explicit authorization.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-025-01 | T-SEC-025 | Reject expired, incomplete and prohibited exceptions. | NOT RUN |
| T-SEC-025-02 | T-SEC-025 | Exercise applicable invalid input, denial or failure for SHALL require accountable owner, expiry and review date for risk exceptions; prohibit waiver of critical isolation or active exploitation blockers.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-026-01 | T-SEC-026 | Test page tampering and whole-file replay scenarios; document detection limits and prevent claims of full VM encryption. | NOT RUN |
| T-SEC-026-02 | T-SEC-026 | Exercise applicable invalid input, denial or failure for SHALL define metadata replay and audit integrity threat model and explicitly disclose disk encryption coverage.; verify safe outcome; refine fixture before execution. | NOT RUN |
| T-SEC-027-01 | T-SEC-027 | Verify offline disk confidentiality, authorized boot and recovery; reject wrong key. | NOT RUN |
| T-SEC-027-02 | T-SEC-027 | Exercise applicable invalid input, denial or failure for SHALL offer qualified VM disk encryption with separate key and recovery policy.; verify safe outcome; refine fixture before execution. | NOT RUN |