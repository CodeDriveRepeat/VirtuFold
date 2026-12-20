# VYR-SPEC-001: Product scope
Version 0.2 | 2026-12-17 | Draft; approval pending

Veyra is a free open-source desktop and headless virtualization manager, Windows 11 Home/Pro x64 first. Rust/Tauri 2/React, upstream QEMU via QMP. No containers, OCI, Kubernetes, custom hypervisor, mandatory cloud or paid feature gates. Linux KVM later; ARM64, BSD, illumos, macOS and clustering deferred. P0 prototype and mandatory safety gates; P1 first full release targets; P2 later qualified capabilities. SHALL is mandatory within assigned phase; SHOULD recommended; MAY optional. No feature is qualified by this specification. Owner approval and independent review required. Sources: ../../research/workstreams.md and issues #1–#9.

P0 includes supported Windows 11 guest installation with UEFI, Secure Boot and TPM; no requirement bypass. P0 is prototype acceptance, P1 full release, P2 later capability. Specification merge is not qualification. Research sources: [virtualization](../../research/virtualization-engineer.md), [Windows](../../research/windows-engineer.md), [security](../../research/security-engineer.md), [compliance](../../research/compliance-auditor.md).
