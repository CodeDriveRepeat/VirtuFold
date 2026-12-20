# VYR-SPEC-008: Licensing and redistribution
Version 0.2 | 2026-12-17 | Draft; approval pending

QEMU separate executable over QMP; GPLv2 and component-specific obligations must be audited for exact distribution. Apache-2.0 adopted by the project owner on 2026-12-20 for project-owned code only; see root LICENSE and NOTICE. Third-party terms remain separate. Inventory firmware, VirtIO, TPM, guest tools and dependencies; record SPDX identifiers, copyright, source locations, hashes, notices and redistribution conditions. User supplies Windows media and license. No public redistribution until legal review, source fulfillment and SBOM complete. Veyra is provisional private codename; trademark serial 99644569 requires clearance. See research #7. No legal conclusion asserted.

SQLCipher Community Edition is selected subject to exact-version license, cryptographic dependency, Windows build and redistribution audit; no commercial edition dependency required. Verify rusqlite feature selection and SBOM.

Before redistribution pin exact QEMU, firmware, VirtIO, TPM, SQLCipher, rusqlite and crypto build; artifact inventory must include hashes, source offer/locations, notices, SPDX and reviewer disposition. No branding clearance yet.

The completed engineering review and remaining distribution gates are recorded in [the 2026-12-20 licensing review](../../research/v0.2/licensing-review-2026-12-20.md). Adoption does not clear the provisional name or authorize redistribution. SQLCipher remains a specification choice and is not implemented or bundled by the active Node manager.
