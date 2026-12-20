# Platform and subnet continuation — 2026-12-20

Continuation of the uncommitted `alpha/platform-network` prototype following
PR #24. This is local prototype evidence; it does not qualify a release.

## Behavior and scope

- Direct QEMU guests use a detached per-guest supervisor. New manager processes
  reconnect using the stored session and query QMP for current status.
  Concurrent inventory requests share an in-flight status query. Uncertain
  ownership remains Unknown; no automatic lock deletion was added.
- CPU accelerators are probed by initializing a paused, diskless QEMU process.
  Creation and launch require explicit selection without automatic substitution.
- Linux VNets group private address space. Each subnet owns a separate libvirt
  network, with overlap and attachment checks. Interrupted removal records intent
  before changing the network, then supports a confirmed retry. An unexpectedly
  missing network without recorded removal intent blocks deletion.
- The initial queue serialized resources against lifecycle changes and blocked
  unrelated power operations during imports. The follow-up below replaces that
  barrier with conflict keys.

The continuation changed QMP status reporting, supervisor coordination, subnet
removal recovery, the affected UI controls, tests and user documentation. It did
not replace the pending Tauri or Slint experiments.

## Verification

Node 22.24.0 on Linux:

- `npm run build` passed.
- `npm test` passed: 23 Node tests and 10 mocked Playwright browser tests.
- `/usr/bin/python3 tests/host_checks.py` passed: 2 storage/ownership checks.
- `/usr/bin/python3 -m unittest discover -s tests -p '*_test.py' -v` passed:
  4 subnet tests, including interrupted removal and missing-network preservation.

A separate ordinary-user smoke check used the host's QEMU 8.2.2
(`1:8.2.2+ds-0ubuntu1.20`). KVM and TCG both initialized successfully. A paused
TCG guest used `-display none -S -m 64 -nodefaults -nic none`, no disks, and a
temporary PID file. A separate Node process reconnected and observed QMP's
`prelaunch` status. Only that disposable process was terminated; its supervisor
removed its lock, and its temporary directory was removed.

The synthetic guest test separately verifies post-restart running/paused status,
concurrent inventory requests and shutdown completion with lock cleanup.

## Remaining evidence and implementation gaps

No existing VM or host network was changed. Real libvirt subnet creation,
guest traffic/isolation, and crash recovery on real libvirt networks were not
tested in this batch. Native Windows WHPX, macOS HVF, packaged guest installs,
Windows 11 firmware/TPM support, and native visual acceptance remain unverified.
No release, deployment or merge was performed.

## Follow-up: capability contract and import concurrency

The follow-up implements schema-versioned backend capability reporting, shared
operation allowlists in the service/adapters/UI, typed mutation outcomes and
explicit network selection. Linux VM creation uses an active network UUID;
legacy callers can still pass an explicit name. Unqualified Windows 11 profile
requests are rejected before allocation. Direct hard reset is labeled Reset and
keeps its data-loss confirmation.

The global barrier was replaced with conflict keys for shared resources and
individual VMs. An ISO import retains the shared resource reservation while
unrelated VM power operations proceed. Attach/detach, eject and removal also
reserve the affected VM. Imports and VM actions have separate browser request
and pending state. Another VM action no longer cancels the import fetch.

Follow-up checks on Node 22.24.0:

- Production build passed.
- 28 Node tests passed. The real HTTP router runs against synthetic host
  commands: a held ISO upload remains pending while another VM's shutdown
  completes; resource creation waits for the import, attachment blocks that
  VM's start, and a third VM's power operation remains available.
- 12 mocked browser tests passed, including shutdown during a held import,
  stable network-ID submission, an initially empty connectivity choice and
  capability-driven controls independent of backend identity.
- 7 Python checks passed: 3 host storage/ownership tests and 4 subnet tests.
  Actual `data_disk` logic with mocked libvirt objects confirms that attachment
  and deletion cannot both succeed, in either order. Scheduler tests exercise
  the same exclusion rule with concurrent requests.

The new JSON contract lives inside `scripts`, which all three existing package
scripts already copy. Native package creation and installation were not run.
This follow-up used no real VM power actions or host network/storage mutations.
See [the architecture decision](browser-service-decision.md) for retained
production requirements, the conservative shared-resource serialization and
the native acceptance work that remains.

The existing manual live installation, data-disk and network scripts now use
explicit network IDs and the VNet/subnet controls. They were syntax-checked with
Node 22; their real-host workflows were not executed. The English, French and
Spanish help text was updated, and the five existing help screenshots were
regenerated with intercepted fictional data. The current network screenshot was
visually inspected. Native desktop rendering remains unverified.
