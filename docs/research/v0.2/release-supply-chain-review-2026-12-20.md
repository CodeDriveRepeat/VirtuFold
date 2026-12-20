# Release and supply-chain engineering review — 2026-12-20

Role: Release and Supply-Chain Engineer, instruction library v0.4.0. Scope is private evaluation, not release approval. Read AGENTS.md, SECURITY.md and VYR-SPEC-009. No host security setting, signing credential, release asset, publication state or production pipeline was changed. No private key or token value was inspected or retained.

## Source-to-artifact map

| Stage | Observed process and trust boundary |
|---|---|
| Source | Active checkout `alpha/platform-network`, HEAD `5389b8ba7381754540424e2833b9f201b3f61594f5db037b1a361597521c43fa` plus uncommitted continuation; writable mirror tested. The generated observation hashes identify individual source files, not a reviewed release commit. |
| Hosted source | `alpha.yml` fetches GitHub's archive at GITHUB_SHA using the ephemeral token, then extracts it. SHA256-format repository commits are 64 hex characters; there is intentionally no dependency on git checkout support. |
| Build | Windows2025/macOS15/Intel15 hosted images; setup-node@v4 and floating Node22; npm ci then TypeScript/Vite build; QEMU smoke check. Native dependencies/runners/pip tools float in places. Linux built separately with system packaging tools and Node22.24.0. |
| Credentials | Workflow contents:read only. No id-token/attestation or release-write permission declared; no release signer identity configured in inspected workflow. Secrets/administration endpoints were not queried. |
| Packages | Linux .deb carries Node and depends on distro QEMU/libvirt. Windows uses pinned QEMU setup SHA512 and Inno. Intel builds hashed QEMU/slirp/pixman archives but other dependencies vary; ARM uses Homebrew QEMU. macOS ad-hoc codesigns embedded binaries; ad-hoc signatures are not Developer ID identity or notarization. |
| Storage | upload-artifact@v4 stores private CI artifacts. Eight live artifact records expire 2027-03-20. ZIP digests are distinct from installer digests. |
| Promotion | Existing v0.3.0-alpha.1 is a DRAFT prerelease with five assets. No publication timestamp. No automated reviewed promotion or withdrawal path was observed. |

[Hosted metadata snapshot](release-audit/hosted-metadata.json) records draft assets and Actions artifact source commits/expiry. The four saved f31a66a installers' sizes and SHA256 were recomputed and matched both the earlier inventory and GitHub draft asset metadata. These matching observations establish byte identity against those references, not signer authenticity or reviewed-source provenance. The saved artifact set can combine source runs; the directory name alone is not proof every installer came from that revision. Exact source correspondence must be independently established before promotion.

## Executed checks

- [Current npm audit](release-audit/npm-audit.json): command `npm --prefix apps/desktop audit --json`, Node22.24.0, returned exit0 and zero known advisories across137 dependency entries. This is a point-in-time registry result, not proof of safety; native libraries/firmware and retired Cargo dependencies were not vulnerability-qualified.
- [Partial SPDX2.3 npm inventory](release-audit/generated/npm.spdx.json): six locked production packages, exact versions and declared license expressions. `filesAnalyzed:false`, concluded license NOASSERTION. Native runtimes, firmware, Node, OS packages and build tools are explicitly excluded. This is not the full release SBOM, not authenticated provenance, and is not a compliance certification. The final JSON passed validation against the [official SPDX v2.3 schema](https://github.com/spdx/spdx-spec/blob/v2.3/schemas/spdx-schema.json) using jsonschema 4.10.3; schema validation does not establish completeness or license clearance.
- [Unsigned observations](release-audit/generated/observations.json): source file hashes, four installer hashes/sizes and signature-container observations. The mirror has no .git, so git_head is null there; actual checkout HEAD is recorded above. Source filename hashing is an observation, not a trusted build attestation.
- Windows PE certificate table size is0: no embedded Authenticode signature. Both macOS pkg XAR tables have no signature element: no installer signing identity. The Linux .deb ar members are debian-binary/control.tar.gz/data.tar.gz, with no embedded signature member. Platform trust/notarization verification was not executed on Linux; no signer trust is claimed.
- Original extracted QEMU binaries have expected Mach-O x86_64 and arm64 architecture respectively. New Linux test package metadata is Package veyra, Version0.3.0~alpha1, Architecture amd64. It contains project LICENSE/NOTICE, full frontend notices and npm metadata. This was archive inspection, not installation or native acceptance.
- Built the Linux package twice in an isolated disposable source/staging copy, without installing it or touching saved release artifacts. [Dry-run results](release-audit/dry-run.json) retain differing SHA256 values: bit reproducibility was not demonstrated. No SOURCE_DATE_EPOCH/reproducible-build policy was configured for these runs.
- Missing-NOTICE failure test returned1 before changing existing private test output. Restored the private fixture afterward. Evidence collector verifies expected digest/size against both references and rejects a tampered artifact; standalone regression test passed (1 test). No upload/promotion transaction exists to exercise partial publication or rollback safely, so those cases remain unrun.

## Findings and accountable owners

- [#29](https://github.com/CodeDriveRepeat/Veyra/issues/29): installer automation lacks required test/accessibility gates, immutable complete build inputs and retained authenticated provenance. Release maintainer owns build/evidence; security reviewer owns identity/promotion review. Existing narrow contents:read permission should be retained.
- [#30](https://github.com/CodeDriveRepeat/Veyra/issues/30): Windows/macOS staging overlays survive retries and recursive packaging can include stale files. This is a source-confirmed static finding; native failure/retry reproduction was not run. Packaging maintainer owns isolated clean staging and native regression tests.
- [#25](https://github.com/CodeDriveRepeat/Veyra/issues/25) retains exact native/firmware SBOM, license notices, source fulfillment, naming clearance, signing/native acceptance and explicit approval. No duplicate license issue was created. Owner/qualified reviewer must resolve naming; packaging/compliance maintainers must deliver exact artifact obligations.
- Accessibility [#27](https://github.com/CodeDriveRepeat/Veyra/issues/27) and [#28](https://github.com/CodeDriveRepeat/Veyra/issues/28) remain open. P0 keyboard/accessibility acceptance is not satisfied by browser automation alone. See [accessibility role review](accessibility-review-2026-12-20.md) for current screen-reader scope and limits.

## Recovery, retention and release disposition

**Disposition: BLOCKED.** Keep the draft unpublished and prohibit candidate promotion until the owner records all applicable gate approvals against exact final hashes. Prior alpha assets are not repaired by local source changes or draft PR26. Do not overwrite the saved assets to make a new build appear to be the same candidate.

For a failed private build: retain logs/source/input identifiers, discard only the build-owned temporary staging directory, rebuild into a new candidate directory, recompute/verify outputs and compare the manifest. Linux's mktemp+EXIT cleanup is already narrowly scoped. Windows/macOS clean retry remains #30. For an incomplete upload: keep candidate unpromoted, inventory which immutable artifact IDs actually exist, verify digests and retry missing outputs under a new candidate/run identity; never infer completion from a job's success alone. This is a required procedure, not a tested promotion transaction.

Before a future approved release, the release owner must define a durable signed evidence store independent of CI expiry, minimum retention and reviewer access; establish withdrawal ownership and an approved previous-version recovery path. Do not change mutable download aliases or delete published assets as an improvised rollback. There is currently no public release to withdraw; no withdrawal or user-system rollback was executed. Native Windows/macOS signing, notarization, clean install/uninstall, artifact transfer ZIP verification, runtime dependency advisory audits and hosted reruns remain blocked/unrun in this Linux session.

## Reproduce the read-only evidence collection

From a checkout/mirror containing node_modules and saved exact evaluation installers:

```
python3 docs/research/v0.2/release-audit/collect.py . /path/to/installers/f31a66a /tmp/veyra-release-evidence
python3 docs/research/v0.2/release-audit/test_collect.py
npm --prefix apps/desktop audit --json
```

The collector runs with ordinary-user permissions, accepts a source archive without .git, does not execute installers or sign/publish anything, and fails on mismatched installer digests/sizes. Its input hosted metadata is a dated API observation, not a trust root; refresh and independently authenticate final expected values before release verification.
