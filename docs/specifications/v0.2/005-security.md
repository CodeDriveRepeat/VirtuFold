# VYR-SPEC-005: Security architecture and threat model
Version 0.2 | 2026-12-17 | Draft; approval pending

Assets: host integrity, VM disks and secrets, service identity, update trust, user data. Adversaries: malicious guest, untrusted local user, malicious image, compromised dependency and remote network peer. Trust boundaries: UI/service, service/broker, service/QEMU, guest/host, installer/update channel. QEMU TCG is not a guest isolation boundary; accelerated 3D trusted only. No claim of malware-analysis-grade containment.

| Threat | Controls |
|---|---|
| Privilege escalation and IPC spoofing | SEC-001–004 |
| Host path escape and malicious images | SEC-005, SEC-014 |
| Resource denial | SEC-006 |
| Guest network and device exposure | SEC-007 |
| Security downgrade | SEC-008–009 |
| Secret theft | SEC-010, SEC-013 |
| Supply-chain compromise | SEC-011–012, SEC-024–025 |
| Metadata theft, key loss, replay | SEC-015–020, SEC-022, SEC-026 |
| Isolation and endpoint escape | SEC-021, SEC-023 |
| Offline guest disk theft | SEC-027 |

| ID | Priority | Normative requirement | Acceptance criterion |
|---|---|---|---|
| VYR-SEC-001 | P0 | SHALL run UI and VM processes without administrative privileges; isolate privileged broker operations. | Inspect tokens and deny arbitrary privileged execution; test WHPX compatibility with restricted token. |
| VYR-SEC-002 | P0 | SHALL authenticate local IPC using OS identity and explicit ACLs; reject remote clients. | Unauthorized local user and remote pipe attempts fail; authorized user succeeds. |
| VYR-SEC-003 | P0 | SHALL authorize every VM operation by owner or explicit grant. | Cross-user and cross-VM negative tests deny access including CLI and API. |
| VYR-SEC-004 | P0 | SHALL keep QMP private and restrict commands to typed allowlisted operations. | External connection and arbitrary QMP/argument injection tests fail. |
| VYR-SEC-005 | P0 | SHALL constrain host file access and validate canonical paths, reparse points and backing chains. | Reject path escape, junction swap and external backing-file fixtures; source disks unchanged. |
| VYR-SEC-006 | P0 | SHALL enforce per-VM CPU, memory, disk and process limits. | Resource exhaustion fixture cannot exceed configured enforceable limits; report unsupported enforcement. |
| VYR-SEC-007 | P0 | SHALL default to isolated networking and deny host sharing. | New VM has no host/LAN/internet reachability or shared folders, clipboard, USB; explicit grants required. |
| VYR-SEC-008 | P0 | SHALL never weaken Secure Boot, VBS or Memory Integrity or silently use TCG. | Compare host security state before/after setup; failed WHPX produces no fallback. |
| VYR-SEC-009 | P0 | SHALL treat TCG and accelerated 3D as trusted-guest-only capabilities. | Untrusted profile cannot enable either; explicit warning and consent for trusted profile. |
| VYR-SEC-010 | P1 | SHALL protect secrets, firmware and TPM state using OS access controls and encryption where appropriate. | Unauthorized read denied; no plaintext secrets in logs; recovery procedure tested. |
| VYR-SEC-011 | P0 | SHALL verify signed release artifacts and updates; reject tampering and rollback attacks. | Alter artifact, signature or version and verify rejection; authorized recovery remains possible. |
| VYR-SEC-012 | P0 | SHALL scan dependencies and define vulnerability remediation and disclosure policy. | SBOM and scan attached; no unresolved critical/high release findings without documented approved exception and review date; critical isolation failures nonwaivable. |
| VYR-SEC-013 | P0 | SHALL record security-relevant operations without guest content. | Verify audit events for elevation, access denial, device grants and configuration changes; redact secrets. |
| VYR-SEC-014 | P0 | SHALL treat imported images and guest-controlled inputs as untrusted. | Fuzz parsers and test malformed images, oversized messages and unexpected QMP events; fail safely. |
| VYR-SEC-015 | P0 | SHALL use SQLCipher Community Edition for persistent management metadata with AES-256 encryption and authenticated pages. | Verify cipher version, encrypted file cannot be read by stock SQLite, correct key opens database. |
| VYR-SEC-016 | P0 | SHALL generate random 256-bit database keys and protect them using OS-backed service-identity key storage; never log or persist plaintext keys. | Unauthorized identity cannot unwrap key; inspect logs and configuration; test Windows DPAPI service identity. |
| VYR-SEC-017 | P0 | SHALL provide recoverable key rotation and disaster recovery without plaintext export. | Rotate key, reject old key, restore authorized backup and inject interruption during rotation. |
| VYR-SEC-018 | P0 | SHALL encrypt database backups and sensitive temporary artifacts; validate WAL and journal handling. | Inspect backup, WAL, journal and temporary files for plaintext fixture secrets; restore encrypted backup. |
| VYR-SEC-019 | P0 | SHALL fail closed on missing key, wrong key, unavailable cipher or unexpected plaintext database. | Inject each condition; no plaintext fallback, overwrite or automatic destructive reset. |
| VYR-SEC-020 | P0 | SHALL verify database integrity and detect tampering; document replay limitations. | Modify encrypted page and verify integrity failure; test recovery and document whole-file rollback threat. |

| VYR-SEC-021 | P0 | SHALL prove Windows process, filesystem, network and resource confinement before enabling untrusted guests. | Native negative tests for host path, network, cross-VM and quota escape; unsupported enforcement blocks launch. |
| VYR-SEC-022 | P0 | SHALL provide separately protected recovery keys with authorized cross-host recovery and key-version retention. | Restore after simulated host loss; reject unauthorized recovery; interrupt rotation and verify old backups remain recoverable. |
| VYR-SEC-023 | P0 | SHALL authenticate console and broker endpoints and bind privileges to verified caller and VM identity. | Reject endpoint squatting, unauthorized console, replay and confused-deputy requests. |
| VYR-SEC-024 | P0 | SHALL allow rollback only through signed recovery policy with minimum security version and explicit authorization. | Reject unsigned or below-floor versions; recover approved compatible metadata without guest data loss. |
| VYR-SEC-025 | P0 | SHALL require accountable owner, expiry and review date for risk exceptions; prohibit waiver of critical isolation or active exploitation blockers. | Reject expired, incomplete and prohibited exceptions. |
| VYR-SEC-026 | P0 | SHALL define metadata replay and audit integrity threat model and explicitly disclose disk encryption coverage. | Test page tampering and whole-file replay scenarios; document detection limits and prevent claims of full VM encryption. |
| VYR-SEC-027 | P1 | SHALL offer qualified VM disk encryption with separate key and recovery policy. | Verify offline disk confidentiality, authorized boot and recovery; reject wrong key. |

Database encryption protects metadata at rest, not a compromised running service or guest disks, snapshots, TPM files or external logs. Whole-file replay requires separate controls. No post-quantum certification claim.
