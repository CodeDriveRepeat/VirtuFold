# Beta candidate fixes — 2026-12-20

Candidate version: **0.3.1-beta.1**. The numeric version advances beyond the old 0.3.0 alpha installer metadata; prerelease identity is retained in filenames and package-specific metadata. The candidate includes runtime, accessibility and packaging fixes for independent platform qualification. This is candidate preparation, not a qualification approval.

## Changes and developer verification

- #27: removed the 360px body minimum. Settings reflow regression passes at 320 CSS pixels without document overflow.
- #28: theme selection restores focus to the trigger; Escape closes the popup and restores focus. Keyboard regressions cover all three themes.
- #30: Windows/macOS use a new owned temporary staging/build/download tree for every invocation, with narrowly scoped cleanup. They never package the old repository stage. Every OS emits a unique candidate directory and versioned filename; prior outputs are preserved.
- Linux normalizes staged timestamps using SOURCE_DATE_EPOCH and rejects non-x86_64 hosts before labeling the package amd64. A two-build fixture comparison at a fixed epoch is byte-identical on this host. This is a scoped repeatability result, not a cross-runner reproducibility claim.
- #29, partial remediation: installer workflow now requires Linux source/unit/browser/Python gates, pins reviewed setup-node/upload-artifact commits and Node 22.24.0, adds Linux candidate packaging, retains the exact source archive and its digest, and records artifact checksums, tool/runner identity and a partial production-npm SPDX inventory. Permissions remain contents:read; there is no automatic publication or signing step.

Local checks: production build passed; **32 Node tests and 14 browser tests passed**. Python ownership/storage and network-group suites passed (3 + 4 tests). PowerShell forced-copy-failure fixtures and macOS command fixtures passed; these are expressly not native Windows/macOS qualification. The evidence generator rejects missing source identity, empty artifact sets and symlinks, and binds candidate digests to observed bytes.

## Outstanding release gates

#25 remains open for exact native licenses, corresponding-source fulfillment, branding disposition and final platform/signing evidence. #29 remains open for complete immutable native/build inputs, authenticated provenance, durable retention beyond expiring CI artifacts, and tested promotion/recovery. A JSON digest inventory is not a trusted attestation. The npm SPDX output excludes Node, QEMU, firmware, native libraries, OS packages and build tools; it is not a complete release SBOM.

The ARM macOS build still refuses to substitute a moving master COPYING when its installed QEMU prefix lacks a matching file. Homebrew/native build inputs remain unresolved. No new signing identity or secret was created. The existing alpha draft/assets are preserved.

Platform Qualification Engineer must independently review the exact candidate revision and artifact hashes, retest the fixed accessibility cases, separate fixture/source checks from native execution, and record a release recommendation before promotion. Missing Windows Home/Pro Intel/AMD evidence, clean install/upgrade/recovery, full native AT and legal/source obligations cannot be inferred from successful packaging.

## Qualification feedback and hosted retry

The first hosted verification gate passed, as did Linux and ARM macOS packaging. Windows exposed a source-archive checksum bootstrap failure because shasum is absent from Git Bash; the workflow now selects sha256sum where available and shasum otherwise. The Platform Qualification Engineer independently verified the extracted Linux candidate's reflow/focus fixes and found stale alpha installer names in the bundled English/French/Spanish guides. Those guides now name the versioned beta candidates while preserving all qualification/signing warnings. A fresh candidate build is required for the updated help files.
