# Single-host virtualization parity program

Product direction approved on 2026-12-26: prioritize **single-host VM management**. vSphere's VM operations are the comparison baseline; a matching feature name is not evidence of equivalent behavior, reliability or platform support. This program remains incomplete until the applicable acceptance gates pass.

The comparison references [vSphere Foundation's documented capabilities](https://www.vmware.com/docs/vmware-vsphere-foundation-faqs), the [current platform overview](https://blogs.vmware.com/cloud-foundation/2026/06/04/explore-whats-new-vmware-vsphere-foundation-9-1-resources-now-available/) and [VM clone/template API semantics](https://developer.broadcom.com/xapis/virtual-storage-lifecycle-management-api/latest/vim.vm.CloneSpec.html), reviewed 2026-12-26. Compare outcomes on a single host; do not claim equivalence to an ESXi/vCenter cluster or to an entire commercial bundle.

Track the overall program in [GitHub issue #80](https://github.com/CodeDriveRepeat/VirtuFold/issues/80).

## Capability and evidence matrix

Statuses describe current source, not published installer availability. “Limited” is deliberately different from parity. Native qualification must cover each advertised OS/backend and distributed installer.

| Capability / user outcome | VirtuFold baseline | Acceptance needed | Stage |
| --- | --- | --- | --- |
| VM inventory, create, start, stop, restart, console | Implemented; platform/profile restrictions | Real installed guests, failed ACPI shutdown, manager relaunch, UUID continuity | 1 |
| Emergency power-off, pause and reset | Hard reset on direct QEMU; no general emergency power-off/pause workflow | Explicit data-loss confirmation, owned process verification, stuck-guest recovery and preserved state | 3 |
| Inventory organization | Resource pages and VM selection; no general folders/tags | Search/filter, folders/tags and context retained across VM workflows | 6 |
| Host capacity and admission control | Implemented reserve and sparse-disk accounting | Combined deployment budgets, exhausted resources, no host exhaustion or unsafe removal | 1 |
| Declarative VM/network provisioning and what-if | Provider and reviewed saved-plan UI implemented | Repeat apply has no changes; drift visible; stale plans rejected; partial apply recoverable | 1 |
| Independent disks and NICs through IaC | Provider 0.5 implementation on direct QEMU; qualification below | Real QCOW2 data survives detach/reattach; UUID/MAC stable; ordered start/teardown; unrelated devices retained | 1 |
| Safe software update, install and rollback | Implemented, qualification incomplete | Exact signed installers, native upgrades, rollback, real guest data and host restart | 1 |
| VMware/VirtualBox/Hyper-V import | Limited standalone disks, BIOS vbox and single-disk OVF | Reviewed multi-disk OVA/OVF, controller mapping, copy preservation, unsupported dependency/checkpoint rejection | 2 |
| Export and portable appliances | Limited stopped system-disk export | Configuration plus multiple disks, firmware/TPM identity handling, verified round trip without overwrites | 2 |
| Full clones and reusable templates | Limited stopped BIOS system-disk clone | Multi-disk UEFI/TPM, generalized guest identity, isolated template immutability and independent restored boot | 2 |
| VM CPU/memory/disk configuration | Stopped configuration; growth limited to BIOS system disks | Preserve data and identity across growth/profile/device changes; filesystem expansion separately verified | 3 |
| CPU/memory hot-add and live device changes | Not implemented | Backend/guest capability discovery, rejection when unsupported, reconnect/rollback without data loss | 3 |
| Guest information and tools | Pinned Ubuntu readiness and console/RDP workflows | Maintained guest-agent integration, IP/OS status, time sync, graceful shutdown, reviewed command boundary | 3 |
| Clipboard, file transfer and console usability | Console text entry only; no clipboard synchronization | Explicit permission, guest identity, both transfer directions, reconnect and accessible controls | 3 |
| Virtual switches, NAT, isolation, bridges | Implemented with external host prerequisites | Packet-level isolation, bridges and VLAN policies on supported host networks; no elevated desktop GUI | 4 |
| Disk pools, placement and policy | Local independent disks; no general datastore policy | Multiple local storage locations, space estimates, safe move/copy, corruption and space-exhaustion recovery | 4 |
| Per-VM limits and workload scheduling | Capacity admission only | CPU/memory/I/O controls through mature backend mechanisms; measured contention, rollback and host reserve | 4 |
| Snapshots with running guests | Offline snapshots only, profile/device restrictions | Supported disk sets, quiescing/consistency contract, restored guest data, failed/interrupted consolidation | 5 |
| Backups and recovery | Verified offline backups and manager-open schedules | Background scheduling, off-host destinations, retention ownership, restored boots, measured recovery objectives | 5 |
| Automatic guest start/stop order | Not implemented as a host background service | Explicit user-service setup, dependency order, reserve checks and recovery after host restart | 5 |
| Suspend/resume and saved state | Not implemented | CPU/backend compatibility, firmware/TPM preservation, resume after relaunch, reject incompatible host changes | 5 |
| GPU/PCI/USB passthrough | Not implemented as a supported product workflow | Capability and isolation checks, supported drivers, narrowly scoped native authorization and real guest qualification | 6 |
| Metrics, alarms, events and audit | Host budgets, diagnostics and selected operation logs | Per-VM CPU/RAM/disk/network histories, explicit failures, bounded retention, useful actionable alarms | 6 |
| VM scale and performance | Provider limits include 16 vCPUs, 32 GiB RAM and a 512 GiB system disk per VM; other profiles vary | Host-bound limits, measured workloads and contention, resource headroom and supported large-VM coverage | 6 |
| Hardware and guest compatibility | x86-64 on QEMU; acceleration/platform dependent | Native ARM guest path, supported virtio devices, Windows/Linux/FreeBSD and actual KVM/WHPX/HVF matrices | 6 |
| Shared administration and operator roles | Local owner and scoped console viewers, not general vSphere-style RBAC | Separate role/account design, server authorization and audit; preserve the existing owner boundary | Later decision |
| Lifecycle and security management | Local owner controls; console viewers scoped separately | Signed updates, dependency maintenance, native permissions, protected credentials and documented support matrix | 1–6 |
| Multi-host inventory, migration, HA, DRS, distributed switches/storage | Not implemented; outside the approved first stage | Separate product/architecture decision and multi-host fault/partition qualification | Later decision |

## Delivery sequence

1. **Reliable single-host automation:** close the existing graceful-shutdown failure; finish independent-device and power dependency ordering; qualify stable installer/update/recovery behavior. Do not disable ownership, state locking, reserve or readiness checks to make tests pass.
2. **Complete VM portability:** review and implement multi-disk appliance import/export, full clones and reusable templates with explicit firmware/TPM/guest-identity rules.
3. **Complete guest and device operations:** integrate mature guest tooling and capability-checked hot-add, richer console workflows and safe disk growth.
4. **Storage, networks and resource policy:** add local datastore placement and supported host network/resource controls, with real contention and isolation tests.
5. **Protection without manual downtime:** expand snapshots, backup scheduling, recovery and saved state only when crash/guest consistency and recovery are demonstrated.
6. **Operational depth and platform qualification:** complete per-VM telemetry/alarms, native guest/hardware coverage and release acceptance. These checks also run throughout earlier stages.

A stage closes only after applicable persistence, API, provider, UI, documentation and failure/recovery behavior is implemented and tested. Keep source/unit, disposable live guest, native installed package and published artifact evidence separate. Existing beta download status does not change merely because a new source feature works.

## Implementation choices

Reuse QEMU/QMP, libvirt and their maintained guest tooling. Before adding hotplug, snapshots, saved state or storage infrastructure, compare their documented supported operations rather than reimplementing hypervisor behavior. Record licensing, platform differences and unsupported cases with the relevant implementation. [Libvirt's domain format](https://www.libvirt.org/formatdomain) documents existing disk, device and guest-agent mechanisms; these are candidates, not a claim of implemented VirtuFold support. Do not copy VMware implementation code or imply VMware compatibility from naming alone.

Retain the [product boundary](../product-scope.md): managed databases, Kubernetes, application catalogs and general cloud services belong to Hearthplane. Supporting a VM's disk/network is in scope. This program does not introduce shared state, credentials or an integration between products.

## What “better” must prove

Targets are concrete: fewer steps from image to a verified guest; accurate saved-plan previews; repeat applies with stable identities; recovery that preserves independently recorded guest data; clear unsupported-feature explanations; accessible UI; portable supported workloads; and transparent release evidence. Compare measured task success, time, recovery and resource use on equivalent workloads before publishing superiority claims. Open tooling, a familiar dashboard or a larger checkbox list alone is not proof of better virtualization.

## Current first-stage acceptance

The checked items below have local Linux/direct-QEMU source evidence in the [qualification report](single-host-parity-qualification.md). They do not close native or final-package qualification.

- [x] Real OpenTofu device graph: create stopped VM → attach independent disk/NIC → apply desired power → check guest readiness.
- [x] Unchanged repeat plan/apply preserves VM/disk/NIC identities and MACs.
- [x] Detach and reattach preserve real independent-disk data; removal of an attachment does not remove the device.
- [x] Destroy stops guests, detaches devices, removes only state-owned infrastructure and converges on repetition.
- [x] Graceful shutdown has a separate exit deadline; delayed-exit/timeout unit checks and the TCG guest lifecycle pass without forcing guests off.
- [x] Run all source/provider/browser regressions and record the exact source and live-test scope.
- [ ] Finish the native/final signed-package gates in [stable readiness](../release/stable-readiness.md).

A passing source or Linux lab result does not close the final native release gate or the remaining stages above.
