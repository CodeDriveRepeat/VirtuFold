# Documentation status and navigation

Reviewed 2026-12-20 against main `89dd6da5778f049e3aede3a42b7b3149453c18c93556ad18c7c3410a93bb5803`, current source and the private release metadata. Owner: project maintainers. Recheck this page and all five manuals after changes to commands, UI labels, data ownership, backend capabilities, package names or release status.

Current project name: **VirtuFold**; repository: [CodeDriveRepeat/VirtuFold](https://github.com/CodeDriveRepeat/VirtuFold). **0.3.3-beta.1** uses the new name and identifiers and is a [published beta prerelease](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.3-beta.1) in the private repository. Outstanding checks remain unverified, with the original independent reports retained. See [branding and pre-release changes](branding.md).

## Current instructions

- [Five-language user manuals](user/README.md): English UI labels are retained in every translation. This is documentation translation, not UI localization.
- [Developer setup and tests](../apps/desktop/README.md)
- [Architecture and implementation boundaries](architecture/overview.md)
- [Roadmap](../ROADMAP.md)

The previous Veyra draft releases have been removed. Their dated research reports retain the original source and artifact identities as historical evidence. Use the current VirtuFold release filenames and checksum manifest for downloads. Version 0.3.3-beta.1 includes all five current manuals and refreshed screenshots.

## Evidence and unresolved gates

[Independent platform qualification](research/v0.2/platform-qualification-beta1-2026-12-20.md) records exact source/artifact identities and **NO-GO for qualified public promotion**. Linux extracted-package first-run/accessibility and actual KVM guest install, disk I/O, networking and restart/reboot/shutdown passed; clean OS installation and native Windows/macOS acceptance are separate unverified layers.

[Release/supply-chain review](research/v0.2/release-supply-chain-review-2026-12-20.md), [beta fixes](research/v0.2/beta-fixes-2026-12-20.md), [licensing review](research/v0.2/licensing-review-2026-12-20.md), [accessibility review](research/v0.2/accessibility-review-2026-12-20.md) and [issue ledger](research/v0.2/issue-status-review-2026-12-20.md) retain dated observations. #27/#28 are closed after retests; [#25](https://github.com/CodeDriveRepeat/VirtuFold/issues/25), [#29](https://github.com/CodeDriveRepeat/VirtuFold/issues/29), [#30](https://github.com/CodeDriveRepeat/VirtuFold/issues/30) and [#8](https://github.com/CodeDriveRepeat/VirtuFold/issues/8) retain distribution, provenance, native retry and qualification gates. Tracker status is authoritative; a documentation edit closes none of them.

## Historical requirements and observations

The [v0.1](specifications/v0.1/README.md) and [v0.2](specifications/v0.2/README.md) specifications are versioned draft requirements, not descriptions of everything currently implemented. Their original NOT RUN tables and approval statements are preserved as snapshots; do not substitute later evidence for formal case-level approval. SQLCipher/UEFI/TPM and the proposed Rust/Tauri architecture are targets, not shipped features.

Documents under `research/`, `reviews/`, `security/` and dated architecture/design records preserve their original scope and test limits. Earlier phrases such as “not started,” “license pending,” “KVM later” or “no agents dispatched” describe that record's date. Consult this index, current source, the latest qualification report and trackers before treating an old observation as present behavior. Historical audit findings are not implicitly resolved by later code or by this index.
