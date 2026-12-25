# Stable release qualification

A successful build is necessary, but does not qualify a stable release. Keep the
application on its beta version until the native results below are complete.
Qualification applies to an exact source revision and the exact installer bytes
that will be distributed. Signing changes those bytes: repeat installation and
publisher verification using the final signed bundle.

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
| Running application protection | Upgrade and removal refuse while a manager, VM supervisor, network worker, or other installed runtime process is active; no process is terminated to make installation succeed. |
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
