# Single-host parity increment: local qualification

Core implementation source: `34d6798fa369cde25ec5bb3e6f2316d40c2fd55f8b7a45fecacb598d0c7046e0`.
Program: [single-host parity](single-host-parity.md); implementation: [PR #81](https://github.com/CodeDriveRepeat/VirtuFold/pull/81).

## Test environment and boundaries

Linux x86-64, ordinary desktop account, isolated disposable home directories and a source-run manager. Real guest execution uses the host's QEMU **8.2.2** and software emulation (**TCG**), bundled OpenTofu **1.13.13+virtufold.1**, provider **0.5.0** and the generated seed helper. This is not a test of a final installer or its bundled QEMU 11.2 runtime. It does not establish native Windows/macOS guest, hardware acceleration, signed-package, interactive guest-console, host-reboot or power-loss qualification.

## Source and browser checks

- Provider `go test -race ./...`, `go vet ./...` and source vulnerability scan pass.
- Generated provider/OpenTofu bundle builds; its binary vulnerability scan reports no findings.
- Linux unit suite: **306 passed, 7 existing platform/environment skips, 0 failures**. Skips remain unverified.
- Playwright suite: **90 passed**. These UI scenarios use API fixtures; the real-service/browser checks below are separate.
- Application production build passes. Linux package/reproducibility tests pass; macOS/Windows packaging command fixtures pass. Command fixtures do not qualify native guest behavior.

## Real OpenTofu, device data and browser operations

`node apps/desktop/tests/iac-live.mjs` passes against the real CLI and direct-QEMU API in disposable storage. Synthetic ISO media creates stopped BIOS VMs; this part does not boot a guest OS.

- A saved plan creates no VM/network; reviewed apply creates the requested resources.
- Repeated apply/plan converges without duplicate VM identities; protected CPU drift is detected.
- Independent disk and NIC attach; a real QCOW2 disk receives a verified byte pattern at offset 1 MiB.
- Detach retains the devices. Reattach retains VM/disk UUIDs, the NIC MAC and the verified disk data.
- Dependency-ordered teardown removes owned infrastructure, preserves an unrelated disk and converges on repetition.
- The real browser terminal and managed preview/apply/teardown buttons operate against the CLI/service, including no-change previews.

## Guest lifecycle

The fresh run **passed** with Ubuntu **26.04.1 LTS**, build `release-20261215`, on TCG. The downloaded/cached image is verified against SHA-256 `6276f470cea9c21de7398fddc0bc4fece670cded8b054792a797e5f80586fd2b` from the official dated Ubuntu release manifest.

Command: `VIRTUFOLD_TEST_LATEST_LTS=1 VIRTUFOLD_TEST_ACCELERATOR=tcg node apps/desktop/tests/iac-guests-live.mjs` (with an optional previously downloaded image cache; its checksum is still checked).

- OS/cloud-init setup completed in both guests; pinned SSH and peer HTTP checks passed.
- Independent disk/NIC attachments preceded web's first boot; VM definitions omitted direct power control.
- An unchanged plan converged with exit 0.
- Repairing externally stopped worker power preserved VM identities and proposed/recreated its readiness gate; apply waited for the restarted guest.
- HTTP failure, host-key mismatch and an intentionally failed readiness resource retained both VMs and state.
- Teardown with guests offline, a failed readiness gate and an exhausted RAM reserve removed owned VMs, independent disks/NICs and networks while preserving an unrelated VNet.
- Repeated teardown converged with exit 0; test guests and owned resources were cleaned up.

The earlier live run exposed a teardown blocker: offline device detach rechecked unchanged VM RAM. After the admission-accounting fix, the **same failed lab** was recovered through OpenTofu with its exhausted reserve unchanged. Both device types detached, owned resources were removed, an unrelated VNet was preserved and a repeated destroy plan converged. The host reserve retained its exhausted value throughout recovery, and guests were shut down gracefully.

## Remaining acceptance

The broader program and the [stable native/final-package gates](../release/stable-readiness.md) remain open. These results support the first source increment; they do not establish full vSphere feature parity or a stable release.
