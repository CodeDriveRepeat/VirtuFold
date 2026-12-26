# Stable release qualification

A successful build is necessary, but does not qualify a stable release. Keep the
application on its beta version until the native results below are complete.
Qualification applies to an exact source revision and the exact installer bytes
that will be distributed. Signing changes those bytes: repeat installation and
publisher verification using the final signed bundle.

## Current review and release decision

Reviewed source: `2bc4ed37a1866a7fd3d3a6837fd32f53ca9a25dcec6dfe15c2c02d8e078f4623`,
including the merged recovery, request-handling and Windows workflow fixes.
**Stable remains blocked.** Source regressions have passed; supported-host,
real-guest and final signed-package qualification remains incomplete.
Published downloads remain beta and may contain an earlier feature set.

### Completed source validation

- [x] Transaction-bound disk-growth recovery preserves changed or substituted
  images; backup retention preserves files outside its recorded recovery point.
  Merged in [#75](https://github.com/CodeDriveRepeat/VirtuFold/pull/75).
- [x] Reviewed connection handling and rejection regression are merged in
  [#76](https://github.com/CodeDriveRepeat/VirtuFold/pull/76).
- [x] Canonical OVF folder containment and Windows disk-rename identity fixes,
  with folder-alias and successive interrupted-growth regressions, are merged in
  [#77](https://github.com/CodeDriveRepeat/VirtuFold/pull/77). Modified-image and
  identical-byte replacement denial checks remain in place.
- [x] Exact merged-source runtime tests passed on Ubuntu 24.04 and Windows Server
  2025: [recorded run 51881873868](https://github.com/CodeDriveRepeat/VirtuFold/actions/runs/51881873868).
  Linux: 186 passed, 2 skipped; Windows: 175 passed, 13 skipped; zero failures.
  The separate Linux cross-account socket-isolation step passed all 7 tests.
  Skips remain unverified. These results do not qualify Windows 11/WHPX, KVM,
  a real installed guest, host restart or final signed installers.

Earlier native-package lifecycle and disposable Linux kernel-restart evidence
remains revision-specific. The [Linux package run 51858682358](https://github.com/CodeDriveRepeat/VirtuFold/actions/runs/51858682358),
[Windows lifecycle run 51850444258](https://github.com/CodeDriveRepeat/VirtuFold/actions/runs/51850444258)
and [Ubuntu restart run 51850444301](https://github.com/CodeDriveRepeat/VirtuFold/actions/runs/51850444301)
exercise package/recovery mechanics and selected fixture data. They do not
establish final-candidate installed-guest or supported-hardware acceptance.
Retain their own source revisions, installer digests and scope with the reports;
do not apply an older result to new installer bytes.

Local regression and browser evidence uses disposable files and API fixtures.
This workspace has no Windows host, `/dev/kvm`, `qemu-img` or complete generated
provider/OpenTofu tool bundle. Missing prerequisites and skipped tests are
coverage gaps, not passes. Recorded hosted results supply source-level evidence, not release approval.

### Remaining stable blockers, in priority order

| Priority | Gate | Required evidence | Responsible role |
| --- | --- | --- | --- |
| 1 | Supported Windows host | Windows 11 x64/WHPX, supported component setup, real installed guest and interactive console; include Home if advertised. | Windows/platform qualification |
| 1 | Supported Linux host | Ubuntu 24.04 x64/KVM with default system-libvirt and direct QEMU; real installed guest, permissions and console. | Linux/platform qualification |
| 2 | Relaunch and host restart | Reconnect to surviving guests without duplicates; a real OS restart with changed boot identity, safe ownership recovery and successful guest boot. | Platform and recovery qualification |
| 2 | Guest data and recovery | Upgrade, rollback and offline backup/restore preserve independently recorded disks, UUIDs, NICs, firmware and TPM; boot restored guests and verify application-created data. | Data/recovery qualification |
| 2 | New VM workflows | Guided Ubuntu readiness, restricted clone/growth, disk export and scheduled offline backup on both real runtimes; verify guest data and interrupted growth/retention. | Platform and recovery qualification |
| 3 | Native access boundaries | Windows state/credential permissions deny a second account, including a preexisting shared directory; Linux real VM network traffic obeys the intended account and project boundaries. | Security and networking qualification |
| 4 | Final distribution | Verify publisher-signed installers and authenticated manifests, then repeat native install/upgrade/rollback/removal and guest-recovery acceptance using those exact final bytes. | Release and platform qualification |
| Conditional | macOS support | Separate native install, guest, restart, signing/notarization and supported update qualification if macOS is included in the stable download set. | macOS/platform qualification |

- [ ] Complete and retain each applicable gate above; source fixtures alone do
  not close a native acceptance gate.
- [ ] Record source revision, exact package digests, host/backend/acceleration,
  guest identity, procedure, expected/observed results and remaining limitations.
- [ ] Review the final supported-platform list and release notes against those
  reports before changing the beta designation.

Windows ACL and live network qualification are open verification tasks, not
claims of demonstrated unauthorized access. The passing Linux cross-account
socket test does not establish every real guest network path.

### Supported scope and explicit exclusions

Native downgrade to the unguarded published Linux package remains unqualified:
its configure hook cannot finalize the newer package-maintenance gate. Do not
advertise that path as a supported rollback. Keep managed-update rollback and
guard-aware native-package downgrade distinct.

Real active-guest power-loss recovery remains unqualified. Normal host restart,
process termination, disk-growth recovery and application rollback do not
establish guest or application crash consistency after power loss.

Scheduled backups currently require an open manager and a stopped, resolved VM.
They are local offline copies, not an OS background service or host-loss
protection. Clone and growth remain restricted to supported stopped BIOS profiles;
guest filesystem expansion is a separate guest operation. Disk export excludes
configuration, firmware and TPM state and does not replace a complete VM backup.
These limits can remain in a stable release when clearly documented; broader
background scheduling, live backup, OVA import and expanded device support are
roadmap features, not prerequisites for this scoped release.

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
