# Documentation status and navigation

Reviewed 2026-12-20 against main `6a97a628c14948b7713cea4321db21ef05e2d8143559c18e416297ffab6c2020`, current source and the private release metadata. Owner: project maintainers. Recheck this page and all five manuals after changes to commands, UI labels, data ownership, backend capabilities, package names or release approvals.

Current project name: **VirtuFold**; repository: [CodeDriveRepeat/VirtuFold](https://github.com/CodeDriveRepeat/VirtuFold). **0.3.3-beta.1** uses the new name and identifiers and is a [published beta prerelease](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.3-beta.1) in the private repository. The owner waived qualification-based publication holds; see the [release decision](owner-release-decision-2026-12-20.md). Outstanding checks remain unverified, with the original independent reports retained. See [branding and pre-release changes](branding.md).

## Current instructions

- [Five-language user manuals](user/README.md): English UI labels are retained in every translation. This is documentation translation, not UI localization.
- [Developer setup and tests](../apps/desktop/README.md)
- [Architecture and implementation boundaries](architecture/overview.md)
- [Roadmap](../ROADMAP.md)

The historical Veyra version 0.3.1-beta.1 is a private unpublished draft with Linux x64, Windows x64 and macOS Intel/ARM installers. Its source is `282a6ed03a8c0921a3c75e95332102684ad868b1602945effa4dcdd47641d328`; newer source documentation does not replace the verified installer bytes. Italian/German manuals are included in updated source and future builds that copy `docs/user`; the existing draft installers retain their original documentation.

The historical Veyra release download `veyra_0.3.1-beta.1_amd64.deb` is a byte-identical filename alias of its CI file `veyra_0.3.1~beta1_amd64.deb`; its internal Debian Version is `0.3.1~beta1`. Use the release's actual checksum manifest and filenames, not an old alpha example.

## Evidence and unresolved gates

[Independent platform qualification](research/v0.2/platform-qualification-beta1-2026-12-20.md) records exact source/artifact identities and **NO-GO for qualified public promotion**. Linux extracted-package first-run/accessibility and actual KVM guest install, disk I/O, networking and restart/reboot/shutdown passed; clean OS installation and native Windows/macOS acceptance are separate unverified layers.

[Release/supply-chain review](research/v0.2/release-supply-chain-review-2026-12-20.md), [beta fixes](research/v0.2/beta-fixes-2026-12-20.md), [licensing review](research/v0.2/licensing-review-2026-12-20.md), [accessibility review](research/v0.2/accessibility-review-2026-12-20.md) and [issue ledger](research/v0.2/issue-status-review-2026-12-20.md) retain dated observations. #27/#28 are closed after retests; [#25](https://github.com/CodeDriveRepeat/VirtuFold/issues/25), [#29](https://github.com/CodeDriveRepeat/VirtuFold/issues/29), [#30](https://github.com/CodeDriveRepeat/VirtuFold/issues/30) and [#8](https://github.com/CodeDriveRepeat/VirtuFold/issues/8) retain distribution, provenance, native retry and qualification gates. Tracker status is authoritative; a documentation edit closes none of them.

## Historical requirements and observations

The [v0.1](specifications/v0.1/README.md) and [v0.2](specifications/v0.2/README.md) specifications are versioned draft requirements, not descriptions of everything currently implemented. Their original NOT RUN tables and approval statements are preserved as snapshots; do not substitute later evidence for formal case-level approval. SQLCipher/UEFI/TPM and the proposed Rust/Tauri architecture are targets, not shipped features.

Documents under `research/`, `reviews/`, `security/` and dated architecture/design records preserve their original scope and test limits. Earlier phrases such as “not started,” “license pending,” “KVM later” or “no agents dispatched” describe that record's date. Consult this index, current source, the latest qualification report and trackers before treating an old observation as present behavior. Historical audit findings are not implicitly resolved by later code or by this index.
