# Product scope: a cloud-style VM workspace

VirtuFold helps you create, run, protect and automate virtual machines on your own computer. Cloud-style resource pages, review steps, activity, capacity views and automation make that VM workflow easier to understand.

## What belongs in VirtuFold

| VM workflow | Supporting resources and controls |
| --- | --- |
| Prepare | OS installer images, reusable ISOs, host/runtime prerequisites and VM capacity budgets |
| Create or import | VM profiles, supported source disks, configuration review and installation |
| Configure | VM CPU, memory, firmware, TPM, boot media, disks, NICs and their networks/subnets |
| Run and connect | VM lifecycle actions, console, guest connection options and scoped remote console viewing |
| Protect and recover | VM snapshots, independent VM backups, restore and interrupted-operation recovery |
| Automate | VM provisioning with required disks, networks and guest-readiness checks through the CLI, terminal and OpenTofu |

This table defines scope, not feature availability. The [feature list](features.md), platform prerequisites and user guides describe what each backend currently supports.

A network, disk or image may have its own resource page and may be created before attachment. Its purpose in VirtuFold remains supporting VM workloads. You manage software installed inside each guest. The local terminal runs with the owner’s host permissions.

See [current features](features.md), the [user guides](user/README.md) and the [VM-focused roadmap](../ROADMAP.md).

## Public language

Describe VirtuFold's capabilities, supported file formats and measurable acceptance goals directly. Keep public documentation, UI, issues, pull requests and release descriptions free of competing-product names and comparisons. Preserve required format/protocol identifiers and upstream legal attribution.
