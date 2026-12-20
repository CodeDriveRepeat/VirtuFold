# GitHub issue review — 2026-12-20

> Historical sequence of dated reviews: earlier counts below are snapshots. As of this documentation review (2026-12-20), 20 issues comprise 5 closed and 15 open; #27/#28 are closed after independent retests. Read [current documentation status](../../README.md) and live trackers for present state. Prior measurements and closure evidence remain unchanged.


Repository: [CodeDriveRepeat/Veyra](https://github.com/CodeDriveRepeat/Veyra).
Reviewed all 15 issues, their recorded scope and existing UX follow-up comment,
merged PRs #10–#14 and #21–#24, and the relevant specification/research/source
records. Live GitHub readback verified **1 closed and 14 open**, each with its
review status, evidence links and remaining closure checklist. The licensing continuation below supersedes that initial count.

Merged evidence is pinned to [main 3b55867cb359](https://github.com/CodeDriveRepeat/Veyra/commit/3b55867cb35980b6a7880ad8623b6508bb14a94c1feec1320d2392c2e89de0cf).
Local uncommitted work on `alpha/platform-network` is identified separately in
issue updates and was not used to claim a merged implementation or qualification.

## Closed

**[#4 — R04: Formal product requirements](https://github.com/CodeDriveRepeat/Veyra/issues/4)**:
closed with GitHub reason **completed** and the existing `documentation` label.

The original task was to write a reviewable numbered v0.1 requirements package,
acceptance criteria and traceability, excluding containers. PR #10 delivered the
baseline and PR #12 delivered its v0.2 continuation. Live document inspection at
the pinned main commit verified:

- 60 v0.1 requirement IDs across the functional, nonfunctional and security tables.
- 60 traceability rows, with no missing, extra or duplicate requirement IDs.
- A verification ID for each requirement, plus documented acceptance/evidence rules.

Sources: [v0.1 index](https://github.com/CodeDriveRepeat/Veyra/blob/3b55867cb35980b6a7880ad8623b6508bb14a94c1feec1320d2392c2e89de0cf/docs/specifications/v0.1/README.md),
[acceptance](https://github.com/CodeDriveRepeat/Veyra/blob/3b55867cb35980b6a7880ad8623b6508bb14a94c1feec1320d2392c2e89de0cf/docs/specifications/v0.1/006-acceptance.md),
[traceability](https://github.com/CodeDriveRepeat/Veyra/blob/3b55867cb35980b6a7880ad8623b6508bb14a94c1feec1320d2392c2e89de0cf/docs/specifications/v0.1/007-traceability.md).

Closure covers the documentation deliverable. Specification approval, implementation,
native acceptance, performance, licensing, security and release gates remain open
under the corresponding issues. No requirement's test status was changed to PASS.

## Kept open and updated

Each issue retains its original description and existing discussion. A dated
status section records completed work, links to merged evidence, local-only
progress where relevant and unchecked closure requirements. No issue was marked
duplicate or not planned. No assignee, milestone or project-board field was changed.

| Issue | Current status | Next closure evidence |
|---|---|---|
| [#1](https://github.com/CodeDriveRepeat/Veyra/issues/1) | In progress — feasibility evidence incomplete | Publish a feature-by-feature supported/experimental matrix against exact QEMU builds for snapshots, disk conversion/migration, USB and guest integration. |
| [#2](https://github.com/CodeDriveRepeat/Veyra/issues/2) | Blocked — native Windows evidence required | Run the four native cells with OS/build, CPU, Secure Boot, VBS/Memory Integrity, WSL2 coexistence, pinned QEMU and hashes recorded. |
| [#3](https://github.com/CodeDriveRepeat/Veyra/issues/3) | In progress — security design and qualification gaps remain | Reconcile every H/M finding with an accountable disposition and evidence, including temporary ownership after restart, input staging and external-client storage races. |
| [#5](https://github.com/CodeDriveRepeat/Veyra/issues/5) | In progress — visual and accessibility acceptance outstanding | Complete the visual-artifact package and 15-screen/state coverage requested in the existing issue comment; reconcile it with the current browser workflow. |
| [#6](https://github.com/CodeDriveRepeat/Veyra/issues/6) | In progress — proposed protocol; benchmarks not executed | Choose and record reference hosts, exact toolchains/guest images, executable CPU/memory/disk/network/startup workloads and comparison configurations. |
| [#7](https://github.com/CodeDriveRepeat/Veyra/issues/7) | Blocked for redistribution — licensing and branding audit incomplete | Audit exact QEMU/firmware/VirtIO/TPM/guest-tool/runtime/dependency artifacts with hashes, SPDX identifiers, notices, source fulfillment and reviewer disposition. |
| [#8](https://github.com/CodeDriveRepeat/Veyra/issues/8) | In progress — regression evidence exists; full qualification blocked | Finish compound-clause decomposition and machine-checkable traceability, and attach case-specific environment/commands/results/artifact hashes/reviewer records. |
| [#9](https://github.com/CodeDriveRepeat/Veyra/issues/9) | In progress — prototype changes await publication and architecture reconciliation | Publish and review the browser-service decision and current supervisor/capability/resource-scheduling changes. |
| [#15](https://github.com/CodeDriveRepeat/Veyra/issues/15) | Blocked — native HCS API and guest-lifecycle evidence absent | Run the probe on native Home/Pro Intel/AMD and record OS/build and caller context. |
| [#16](https://github.com/CodeDriveRepeat/Veyra/issues/16) | Blocked — native HCN and supported QEMU integration unproven | Run documented native HCN enumeration with OS/build, access context and results recorded. |
| [#17](https://github.com/CodeDriveRepeat/Veyra/issues/17) | Not started — benchmark execution depends on native feasibility | Pin the WSL behavior/source revisions being evaluated and define reproducible memory-pressure/reclaim workloads. |
| [#18](https://github.com/CodeDriveRepeat/Veyra/issues/18) | Not started — guest communication transport evaluation incomplete | Pin and review the relevant WslCoreVm/guest-agent patterns and define authorization and lifecycle requirements. |
| [#19](https://github.com/CodeDriveRepeat/Veyra/issues/19) | Deferred — experimental capability assessment incomplete | Produce a pinned-revision architecture/API/support/security assessment for WSLg and GPU-P before scheduling native experiments. |
| [#20](https://github.com/CodeDriveRepeat/Veyra/issues/20) | Pending audit — exact-revision and per-file reuse evidence missing | Record exact upstream revisions, candidate files, per-file licenses/SPDX/copyright and required notices. |

The full per-issue closure requirements are recorded in each linked issue body.
Existing draft test cases and research runbooks are preparation; they are not
native execution evidence. #5 retains its requested visual-artifact and
accessibility/usability scope. #6 stays open because proposed budgets do not
provide reproducible measured baselines. #8 retains the full native, packaged and
fault-injection qualification work. #9 retains publication and review of the
browser-service decision and prototype changes.

## Verification boundary

This pass changed GitHub issue descriptions and #4's state/label, and added this
local ledger. It did not commit or publish the pending application changes, rerun
runtime tests, accept security/legal risks, approve redistribution or authorize a
release. Source review used the recorded merged and local test evidence with
their respective limits. Final live API readback verified all 15 intended
descriptions and states, including #4's `completed` reason.

## Licensing continuation — verified 2026-12-20

[#7](https://github.com/CodeDriveRepeat/Veyra/issues/7) and [#20](https://github.com/CodeDriveRepeat/Veyra/issues/20) are now **closed, completed** for their research deliverables. The owner approved Apache-2.0 for project-owned code. [Draft PR #26](https://github.com/CodeDriveRepeat/Veyra/pull/26) contains the license adoption, frontend notice generation, exact artifact inventory, per-file upstream decisions and [dated review](licensing-review-2026-12-20.md). It remains unmerged.

The initial checklist mixed research completion with release acceptance. All unresolved native SBOM/notices/source fulfillment, Windows payload inspection, ARM pinning and branding clearance criteria remain unchecked under new [#25](https://github.com/CodeDriveRepeat/Veyra/issues/25), which is **open and blocked**. No distribution or trademark clearance is implied. Actual #15, Native HCS on Windows Home, remains open; the user clarified that R15 meant #20.

Live readback now verifies 16 issues: **3 closed (#4, #7, #20), 13 open**, excluding pull requests. The other research/native statuses above remain applicable. Local build, all 30 Node tests and new Linux package notice inspection passed. Windows/macOS packaging, complete native source fulfillment and naming clearance were not completed.

## Accessibility and release role continuation — verified 2026-12-20

Accessibility Tester filed [#27](https://github.com/CodeDriveRepeat/Veyra/issues/27) (320px reflow) and [#28](https://github.com/CodeDriveRepeat/Veyra/issues/28) (theme keyboard focus). Real read-only manager probes and bounded isolated Orca AT-SPI/requested-speech observations are documented; audible output, braille and full native/lifecycle acceptance remain unverified.

Release and Supply-Chain Engineer filed [#29](https://github.com/CodeDriveRepeat/Veyra/issues/29) (build/trust/retention gates) and [#30](https://github.com/CodeDriveRepeat/Veyra/issues/30) (stale native staging). Four saved installer hashes/sizes matched draft metadata; npm audit reported no known advisories in scope; the partial npm SPDX JSON passed official schema validation. Linux build and missing-notice failure checks ran privately; the two build digests differed. Signing/native completeness/provenance/recovery remain unresolved.

[Draft PR #31](https://github.com/CodeDriveRepeat/Veyra/pull/31), stacked on #26, retains both role reports, scripts and sanitized evidence. #5/#8/#25 now link the results. All four new findings remain open. Live readback verifies **20 issues: 3 closed, 17 open**, excluding PRs. The existing v0.3.0-alpha.1 release remains an unpublished draft with five assets; no asset or publication state changed.

## Beta fixes and independent qualification — 2026-12-20

#27/#28 are closed completed after developer fixes and independent extracted-package accessibility retests. #30 staging implementation is fixed and all native/Linux packagers build, with native retry/install acceptance still open. #29 has source/unit/browser/Python gates, action/Node pins, exact source archives and per-artifact evidence; complete native trust/input/provenance policy remains open.

[PR32](https://github.com/CodeDriveRepeat/Veyra/pull/32) contains the full real-runtime candidate and fixes. [PR33](https://github.com/CodeDriveRepeat/Veyra/pull/33) was merged during qualification; [PR34](https://github.com/CodeDriveRepeat/Veyra/pull/34) retains final independent evidence. Source282a6ed03a8c0921a3c75e95332102684ad868b1602945effa4dcdd47641d328 built successfully in [run50663932402](https://github.com/CodeDriveRepeat/Veyra/actions/runs/50663932402), all5jobs.

Private beta draft v0.3.1-beta.1, release490303472, contains four installers plus source/checksums/scopedSBOM/unsigned observations/qualification evidence (17verifiedassets). It remains unpublished. Linux release filename is veyra_0.3.1-beta.1_amd64.deb, an unchanged-byte alias of the CI filename containing~; the manifest and checksums use the actual release download name. Existing alpha release/assets remain intact.

Platform Qualification Engineer recommendation: **NO-GO for qualified public promotion**. Exact hosted Linux first-run/reflow/focus and actual source guest install/diskIO/NAT/HTTPS/restart/reboot/shutdown passed; original18VM/5network baseline restored. Mandatory WindowsHome/ProIntelAMD, native clean-install/upgrade/recovery/trust, fullAT, licensing/source/branding and trusted-provenance gates remain open under25/29/30/8. No security setting, signature identity or qualification approval was fabricated.
