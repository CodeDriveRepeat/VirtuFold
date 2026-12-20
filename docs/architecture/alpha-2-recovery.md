# Alpha 2 recovery work

The browser interface remains the product UI. Linux uses libvirt, and Windows and macOS use the direct QEMU adapter.

This change stages direct profiles until creation finishes, isolates damaged records, reports unresolved ownership as unknown, correlates QMP commands and checks shutdown completion. Linux records provisioning and removal phases so interrupted removal can resume after checking storage identity and dependencies again. The interface presents errors and a confirmed resume-removal action only for eligible removal journals.

Offline and NAT are connection modes, excluded from counts of shared networks. The Linux address range screen now states that independent subnet creation is unavailable.

Remaining work includes durable supervisor reconnection, reconciliation of ambiguous allocation, power-loss durability, explicit backend capabilities, resource-scoped mutation scheduling, host accelerator qualification, separate VNet/subnet resources, and native installer and guest acceptance. Stale locks and incomplete staging folders remain preserved for manual reconciliation. Existing guests must not be used as recovery fixtures.

No Alpha 2 production qualification follows from these unit or browser checks. The existing alpha installers have not been replaced.
