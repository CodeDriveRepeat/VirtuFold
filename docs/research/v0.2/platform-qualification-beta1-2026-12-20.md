# Independent Platform Qualification Engineer — beta 1, 2026-12-20

**Recommendation: NO-GO for a qualified multi-platform beta release under the current criteria.** Linux package extraction/first-run and the fixed accessibility cases pass, but they cannot substitute for Windows-first mandatory qualification or licensing/source/signing gates. The user's request authorizes beta preparation after review; this report does not waive requirements or approve publication.

## Candidate identity

Reviewed source: `68c7ecd401b5e53594f3da8f12f0631fb5b3a7c17575cdca29155692cb983cff`, PR #32, version 0.3.1-beta.1. Exact local installer `veyra_0.3.1~beta1_amd64.deb`, size 44,721,002 bytes, SHA-256 **31dbea04b455bff5ab9636e4c111a8b278818e306386bccf681051d783953d40**. SOURCE_DATE_EPOCH 1797791165. Artifact digest independently recomputed, matching its unsigned build observations. Eighteen packaged runtime files match inspected source bytes ([hashes](platform-qualification-beta1/runtime-hashes.json)). This is byte identity, not authenticated build provenance.

Environment: Zorin OS 18.2, x86_64, Linux 7.0.0-44-generic, Node 22.24.0, Playwright Chromium 161.0.8219.4. Tests run as the ordinary desktop user. Existing 18 VM/5 network inventory was inspected read-only; no approved Windows or macOS qualification environment was identified in that inventory. Other external machines were not assessed. Host settings/security controls and existing guests were unchanged.

## Matrix and verification layers

| Target/layer | Result | Limits |
|---|---|---|
| Linux x86_64 package archive | PASS | dpkg metadata Package veyra, Version 0.3.1~beta1, Architecture amd64; dependencies and required license files present. No system installation. |
| Extracted Linux package first-run | PASS | Bundled Node/service started on isolated port 1451 with fresh private state; real libvirt inventory returned. Process stopped after testing. |
| Extracted package #27/#28 retest | PASS | Settings document width 320 at 320 CSS pixels; all three theme selections and Escape returned focus to trigger. No API mutations. [Probe results](platform-qualification-beta1/packaged-probe.json). |
| Source/unit/browser/Python | Developer PASS | Parent records 32 Node, 14 browser, 7 Python checks, command fixtures and actionlint. These are not native Windows/macOS or clean-install evidence. |
| Windows 11 Home/Pro x64 × Intel/AMD | BLOCKED | No native OS/build/CPU/security/WHPX/WSL2 matrix execution. Installer build alone cannot establish these cells. |
| macOS Intel/ARM | BLOCKED | No native install/update/uninstall, Gatekeeper/notarization/trust or runtime/AT qualification here. |
| Linux clean install/upgrade/uninstall | NOT RUN | Archive extraction and process launch do not execute dpkg/desktop registration/dependency resolution on a clean target. Host was not used as an installation target. |
| Other architectures/OS/peripherals/locales | UNQUALIFIED | ARM64/BSD/illumos scope is deferred or unresolved; no claims added. Only English keyboard workflows were exercised. |

## Retest and remaining acceptance

The independent extracted-package retest confirms the observed #27 reflow and #28 focus defects are fixed for this Linux browser profile. This does not close all P0 accessibility acceptance: audible/braille, NVDA/JAWS/VoiceOver, lifecycle/error/consent announcements and full zoom/input combinations remain unqualified. Prior Orca requested-speech evidence is distinct from audible synthesis verification.

#30 source review confirms fresh owned temp staging, per-invocation output directories and cleanup. PowerShell/macOS command fixtures are useful regression checks; native failure/retry/installation and recovery remain required. #29 has improved CI test gating and pinned Node/actions; full native input pinning, trusted provenance and durable retention/recovery remain open. #25 retains exact native/firmware license notices, corresponding source, naming and signing acceptance. None is implicitly waived by this review.

Hosted run 50663093073: parent reports verify job passed; initial Windows candidate build failed at unavailable `shasum`. Parent is fixing that workflow-only issue and will rerun. This report's exact local artifact remains the above digest; later pipeline artifacts or commits require separate identities and checks.

Upgrade/rollback/uninstall, backup/restore, constrained-space and interrupted package installation, offline dependency resolution, device passthrough, Windows guest UEFI/Secure Boot/TPM and benchmark/resource-use acceptance remain NOT RUN. No published-artifact transfer/trust verification occurred. Release owner must retain candidate as unpromoted until applicable requirements pass or explicitly reviewed scope changes are recorded; Windows safety requirements cannot be inferred from Linux success.

## Reproduction

Use `sha256sum`, `dpkg-deb -f` and `dpkg-deb -x` on the named exact artifact. Launch its extracted `opt/veyra/node` with the extracted `scripts/serve.mjs --no-open`, VEYRA_PORT=1451 and a new XDG_STATE_HOME. Navigate real Settings, test theme selection/Escape and 320px reflow, and verify GET inventory. Stop only the owned service/browser. No host installation is authorized by this procedure. The source runtime regression is separately `node tests/live-runtime.mjs`; it creates explicitly owned disposable resources and must preserve the inventory baseline.

## Independent real guest runtime acceptance

Executed the reviewed candidate-source opt-in live-runtime script with actual KVM/libvirt, no intercepted APIs or host-command mocks. Verified Alpine ISO installed to QCOW2, disk boot after ISO eject, writes on system/data disks, rejection of in-use disk removal, real NAT/DHCP and guest HTTPS, manager restart preserving guest boot identity, guest reboot and persisted markers, graceful shutdown. Exact test-owned resources were removed; original 18 VM/5 network inventory restored with no cleanup errors. [Sanitized result](platform-qualification-beta1/live-runtime-result.json). Raw serial/API logs stay in ignored test evidence, not published.

This is source-runtime guest acceptance on this Linux host, distinct from the extracted-package first-run test and from clean installation or Windows/macOS qualification. It improves Linux runtime confidence but does not change the NO-GO recommendation against the documented Windows-first/full distribution gates.

## Updated candidate retest

Source `a3e664ead8d854e50f11509d0943b23baddd22697bf66e87515dbb0d5ef17118`, same version, newly built exact `.deb` SHA-256 **6a03d8315f7c7134e2018e18c14b8e1eb01edf7494e2bd7547cf7478823b4353**, SOURCE_DATE_EPOCH 1797791476. Prior artifact evidence above is retained, not overwritten. The revised artifact digest was independently recomputed. All 25 packaged runtime/dist files are byte-identical to the first reviewed candidate (generated Python cache excluded); updated English/French/Spanish packaged manuals now name the beta Debian version. [Comparison](platform-qualification-beta1/updated-candidate.json).

Launched this newly extracted package again with its own bundled Node, isolated service/profile and real read-only libvirt API. First-run, 320px reflow and theme selection/Escape focus all pass again; no API mutation occurred. [Updated probe](platform-qualification-beta1/packaged-probe-updated.json). Previous actual guest acceptance is reused only because runtime/dist identity was independently established. Hosted run 50663598097 belongs to this source; its native artifact results must be recorded separately. NO-GO remains unchanged for qualified multi-platform release until the unresolved platform/distribution gates pass.

## Final-source hosted artifact inspection

Source `282a6ed03a8c0921a3c75e95332102684ad868b1602945effa4dcdd47641d328`, hosted workflow run 50663932402. Independently recomputed the downloaded Linux/Windows/macOS ARM installer hashes and inspected package/container metadata; see [final CI inspection](platform-qualification-beta1/final-ci-inspection.json) for exact identities. This is a distinct versioned artifact inspection, not a replacement of previous local evidence. Parent separately checked ZIP transport and source-archive digests against hosted metadata.

The final hosted Linux `.deb` hash is **149da78c55a25c633ce809d201a94097f5cc83b1bb6827bfbb98104dbce9eea8**. Package metadata remains veyra/0.3.1~beta1/amd64. Its 34 runtime/dist/manual files match the previously retested package (generated Python caches excluded). Its own extracted bundled Node/service also passed fresh real-API first-run, 320px reflow and theme focus/Escape tests, with no API mutations ([CI package probe](platform-qualification-beta1/packaged-probe-ci.json)). No repeated guest execution was needed for unchanged application code.

The actual Windows installer has zero bytes in its PE Authenticode certificate table; the macOS ARM pkg has no XAR signature element. These are format/container observations on Linux, not native signature trust, Gatekeeper/notarization, installation or Windows Home/Pro qualification. Intel macOS build was still pending at this observation. A private **unpublished draft** may retain these candidate artifacts for review with this NO-GO status prominently attached; that is not approval to publish or promote them as qualified. Mandatory native/distribution gates and NO-GO recommendation remain unchanged.

### Completed hosted matrix and Intel artifact

Final run 50663932402 subsequently completed successfully: verify plus Linux, Windows, macOS ARM and macOS Intel packaging jobs. The Intel installer was independently hashed after arrival: `Veyra-0.3.1-beta.1-macOS-x86_64.pkg`, 68,475,447 bytes, SHA-256 **aed53d5c2d88f51d29ebe56e206e0c309cb6f7aa9441d91261ff2b496b651822**. Its XAR table contains no signature element. The final inspection JSON now includes all four installer records for source 282a6ed03a8c0921a3c75e95332102684ad868b1602945effa4dcdd47641d328. Earlier “Intel pending” statements describe the earlier observation, superseded by this completion.

This adds successful **hosted build** evidence only. Native installation, Home/Pro compatibility, WHPX/guest security, signing identity/trust/notarization and full AT/recovery acceptance remain unverified. CI logs warn that pinned v4 action code requesting Node20 execution is forced to Node24 by the runner; product/build Node22.24.0 remains explicitly pinned. Action commit pinning therefore does not imply an entirely immutable runner/action execution toolchain; #29 retains that gap.

The project retained candidates in private unpublished draft release 490303472, with NO-GO noted. Draft existence and all-green package jobs do not change this qualification recommendation. No qualified public beta promotion is approved by this report.
