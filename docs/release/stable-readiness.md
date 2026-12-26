# Stable release qualification

A successful build is necessary, but does not qualify a stable release. Keep the
application on its beta version until the native results below are complete.
Qualification applies to an exact source revision and the exact installer bytes
that will be distributed. Signing changes those bytes: repeat installation and
publisher verification using the final signed bundle.

## Current review and release decision

Reviewed merged source `52680e70da1d60c62546704fb15154b4f2c0f262576bfaab0a105ea8428eebc7`
after the native recovery and VM-focused workflow changes. **Stable remains
blocked.** The Windows and Linux reviews found no new reproducible runtime defect
in the paths exercised below; this is not a substitute for the outstanding
supported-host and final-package qualification.

### Verified evidence

- [x] Merged-source runtime recovery matrix passed on Ubuntu 24.04 and Windows
  Server 2025: [run 51858730045](https://github.com/CodeDriveRepeat/VirtuFold/actions/runs/51858730045).
- [x] Linux native package lifecycle passed for both the pinned published-package
  baseline and the guard-aware lower-version fixture:
  [run 51858682358](https://github.com/CodeDriveRepeat/VirtuFold/actions/runs/51858682358).
  The logged JSON results were reviewed: active manager/detached-QEMU upgrade
  refusal, installed launch, managed activation/rollback, failed-health rollback,
  removal/reinstall and selected guest-data preservation passed. Native downgrade
  and launch-during-maintenance passed for the guard-aware fixture only.
- [x] Local Linux package guard fixtures: 6 passed. Socket isolation, owned-lock
  recovery, launcher and manager-instance checks: 22 passed, 1 privileged
  second-account case skipped. A real TCP UID mismatch and pre-verification frame
  rejection passed; the skipped case does not establish cross-account isolation.
- [x] Local portable Windows transaction/update regressions: 35 passed,
  1 Windows-only case skipped. Covered interrupted replacement/recovery,
  installer owner checks, retained-payload rollback, corrupt-base rejection,
  low-space admission and failed-health rollback. These ran on Linux and do not
  establish Windows-native behavior.
- [x] All 81 local Playwright browser checks passed, including dashboard workflow
  actions, backup/restore, recovery errors, keyboard navigation and narrow-screen
  layouts. These use API fixtures, not native hypervisor or real guest acceptance.
- [x] Production frontend build passed. Production dependency audit reported
  zero known vulnerabilities at review time; this is not a security certification.

The Linux native run used PR source
`32673a37fbde90e8ba966a02d55ed7bb4b674db937a2cc61b5baff3dd6888fdf`,
now merged into the reviewed source; both revisions have Git tree
`7e52cf568439b5383ba989489d35a223d75473fb28f461de9455c277628bcf1c`.
Both lifecycle cases produced candidate
Debian SHA-256
`4027224722d8899997b73a865e687083997e1c1d1b71b6b4a0a445f41074c051`.
The published baseline SHA-256 was
`da70b37dfa0814c9035b7372f607d57b052a4058e50713dc4a43ed6a1e586ef2`.
The released baseline and candidate share a Debian version: that case establishes
older-source replacement/data compatibility, not version ordering. The other
case establishes version ordering and downgrade mechanics using the same source.
Neither case booted an installed guest OS or restarted the host.

The fresh local workspace has no `/dev/kvm`, Windows host, `qemu-img`, or generated
provider/OpenTofu tool bundle. Its broader unit run recorded 223 passed,
8 skipped and 7 failed: four real-format import cases require `qemu-img`, and
three seed/shell/package cases require the generated tooling. These checks remain
incomplete locally; do not report the full local unit suite as passing. Reproduce
the CI prerequisites (`npm run build:provider` and QEMU tools) before retrying.
The candidate [verification job](https://github.com/CodeDriveRepeat/VirtuFold/actions/runs/51858682475)
has completed its `npm test`, production audit and provider verification steps
successfully with those prerequisites; its live OpenTofu acceptance is still
pending at this review snapshot. Passing individual steps do not imply the
entire workflow has completed.

Earlier native evidence remains useful but is revision-specific:
[Windows run 51850444258](https://github.com/CodeDriveRepeat/VirtuFold/actions/runs/51850444258)
passed 19 native lifecycle checks on Windows Server 2025 at source `47dab8d`,
including installation, upgrade, backup/restore, managed/native rollback,
entry-point restoration and removal. The
[Ubuntu restart run 51850444301](https://github.com/CodeDriveRepeat/VirtuFold/actions/runs/51850444301)
at that source changed the disposable VM's kernel boot identity, retained data,
recovered previous-boot locks, relaunched the installed app and restarted the
same blank BIOS fixture. Neither report establishes Windows 11/WHPX, Linux
KVM/libvirt, an installed guest OS or final signed-package qualification.

### Remaining stable blockers

- [ ] Qualify guided Ubuntu provisioning, restricted clone/disk growth, export and scheduled offline backups on real supported Windows/Linux runtimes. Verify original and cloned guest data, interrupted growth/retention recovery, managed-service ownership boundaries where applicable, and guest filesystem expansion separately. Source/HTTP/browser fixtures do not close these native acceptance gates.

- [ ] Qualify Windows 11 x64/WHPX with a real installed guest, native host restart,
  firmware/TPM preservation, supported component setup and interactive console.
- [ ] Qualify Linux KVM and default system-libvirt installed-guest workflows,
  permissions and restart on a supported dedicated host; retain a real
  second-account isolation result. This workspace cannot establish these.
- [ ] Qualify real guest data/firmware/TPM after upgrade, rollback and backup/restore
  on supported hosts. Blank BIOS fixtures do not close this gate.
- [ ] Review current native Windows and disposable Linux kernel-restart results
  for the merged VM workflow source; retain their exact installer bytes and
  digests. Older passing runs are evidence for their recorded revisions only.
- [ ] Verify final publisher-signed installers and update manifests, then repeat
  installation/recovery qualification against those exact final bytes.
- [ ] Qualify macOS separately if it is included in the stable download set.

Native downgrade to the unguarded published Linux package remains unqualified:
its configure hook cannot finalize the newer package-maintenance gate. Do not
advertise that path as a supported rollback; distinguish it from managed-update
rollback and guard-aware native-package downgrade. Real active-guest power-loss
recovery is also unqualified. Keep these limitations in the release decision.

## Required Windows and Linux results

Retain command output, machine identity, installer and update-manifest digests,
start/end times, and a JSON result for each test host. A failed or unavailable
check remains a release blocker; a skipped check does not count as a pass.
Test upgrades from a previously published package with representative saved
guests. A lower package-version fixture built from the candidate source tests
package-manager mechanics, but does not establish compatibility with an older
released application's data and startup behavior.

| Gate | Required observation |
| --- | --- |
| Clean installation | Native installer succeeds; ordinary user launches the installed entry point and authenticates to its real API. |
| Running application protection | Upgrade and removal refuse while a manager, VM supervisor, guest or unverified installed-runtime owner is active. Never kill a guest or manager to force maintenance. Explicit preparation may retire authenticated idle network workers only after proving no live manager or guest owns them. |
| Package upgrade | An older installed package upgrades to the candidate after shutdown; application registration and shortcuts remain correct. |
| Data preservation | Existing guest UUID, disks, NIC/network identity, firmware and TPM state survive upgrade and rollback. Compare independently recorded bytes and identities, then boot the guest. |
| Managed update | Extracted, digest-verified candidate activates using the installed CLI; a deliberately unhealthy candidate restores the previous active version. |
| Explicit rollback | Installed CLI returns to the retained known-good version; the installed launcher and real API still work. |
| Backup/restore | Back up an offline guest, verify the bundle, restore after removing only the disposable source guest, and boot the restored guest. |
| Application relaunch | Closing/reopening the manager reconnects to the existing instance or surviving guest without duplicating it. |
| Host restart | Before/after host boot identities differ. After a real OS restart, launch the installed application as the same ordinary user, recover stale ownership safely, and boot the preserved guest. |
| Removal | Native removal deletes application registration and entry points, retains guest data/backups, and does not remove unrelated software or host services. |

For Windows, qualify a supported Windows 11 x64 host with WHPX, the supported
firmware/TPM runtime, and a real guest installation and cold boot. Windows Server
2025 hosted CI with TCG is useful native installer coverage; it cannot substitute
for Windows 11/WHPX or a host restart. Include optional Windows-component setup
when that feature is part of the release claim.

For Linux, qualify Ubuntu 24.04 x64 with KVM and the default system-libvirt
backend, as well as the direct-QEMU backend. Include a separate Unix account
attempting access to a virtual-LAN socket. TCG and mocked libvirt tests cannot
qualify KVM, libvirt permissions, host restart, or real guest boot.

Do not reboot a shared development machine. Use a disposable or dedicated test
host, retain the before-restart evidence outside temporary directories, and run
the continuation from that same installed account. Restarting Node, restarting a
guest, changing the system clock, and injecting a different boot ID into a unit
test do not establish a host restart.

### Recording a real host restart

`native/tests/host-reboot-qualification.mjs` is a two-stage helper. Run it as the
ordinary installed account on a dedicated test host, using an unused evidence
directory outside temporary storage. It never restarts the machine itself.
Pass one `--data` argument for each stopped disposable guest disk, firmware,
TPM or configuration file whose bytes must survive the restart. For example:

```sh
node native/tests/host-reboot-qualification.mjs prepare \
  --evidence /home/tester/qualification/restart-01 \
  --app /opt/virtufold --source-revision EXACT_SOURCE_SHA \
  --data /home/tester/VMs/VirtuFold/DISPOSABLE_UUID/disk.qcow2
# Restart the dedicated test OS normally, then sign in as the same account.
node native/tests/host-reboot-qualification.mjs verify \
  --evidence /home/tester/qualification/restart-01 --app /opt/virtufold
```

On Windows use the installed `node.exe`, the per-user installed application
directory, and absolute Windows paths. Preparation records native machine and
kernel boot identities, the installed application manifest digest, selected
file hashes, and real mutation/worker ownership locks. Verification refuses a
same-boot or different-account/host continuation before reclaiming those locks.
Retain `host-restart-before.json` and `host-restart-result.json` with the native
lifecycle report. This helper qualifies only host restart, previous-boot lock
recovery and selected file preservation: it explicitly leaves installed
application relaunch and guest boot unqualified until those are tested too.

## Publisher and release decision

Follow [publisher signing and notarization](signing.md) for the protected signing
pipeline. Require its completed final bundle, verified publisher identities,
manifest signature and checksums. Keep private keys out of qualification logs.
Credential-free signing regression tests establish pipeline behavior, not a
signed release.

Record the supported operating systems explicitly. If macOS remains in the
stable download set, its native installation, signing/notarization, guest and
restart results are required too. Windows/Linux results cannot qualify macOS.

Only mark the release stable after reviewing all native reports, unresolved
issues, final signed artifacts, and version/release notes together. Stage a
draft release against the qualified source revision; publishing is a separate
maintainer decision. Preserve failed runs as well as successful runs so the
release decision is reviewable.
