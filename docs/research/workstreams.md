# Parallel research workstreams

> Historical/versioned record: original decisions, dates and verification statuses below are preserved. Read [current documentation status](../README.md) for implemented behavior and later evidence; this record is not current release approval.


| Workstream | Issue | Output |
|---|---|---|
| WS01 Virtualization | #1 | virtualization-engineer.md |
| WS02 Windows | #2 | windows-engineer.md |
| WS03 Security | #3 | security-engineer.md |
| WS04 Compliance | #7 | compliance-auditor.md |

Research reports record sources, pinned versions, test environment, actual results, untested claims and acceptance criteria. Requirements (#4), architecture (#9) and QA (#8) track the corresponding specifications, interfaces and evidence. Independent review remains required for qualification.

## Initial upstream references
- https://www.qemu.org/docs/master/system/whpx.html — WHPX supports x86-64 and ARM64, requires Windows Hypervisor Platform; Windows Home native validation remains mandatory.
- https://www.qemu.org/docs/master/interop/qmp-spec.html — JSON management protocol.
- https://www.qemu.org/docs/master/interop/qemu-qmp-ref.html — capabilities negotiation and schema discovery.
- https://www.qemu.org/docs/master/ — upstream GPLv2 notice; component-specific redistribution audit required.

Master documentation is preliminary evidence only; pin a stable release before experiments. Native execution and tests remain pending in this research outline.
