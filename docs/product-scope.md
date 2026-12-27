# Product scope: a cloud-style VM workspace

VirtuFold helps you create, run, protect and automate virtual machines on your own computer. Cloud-style resource pages, review steps, activity, capacity views and automation make that VM workflow easier to understand. They do not turn VirtuFold into a general cloud services platform.

[Hearthplane](https://github.com/CodeDriveRepeat/Hearthplane) is the broader local cloud platform. VM management is the intentional overlap between the products.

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

A network, disk or image may have its own resource page and may be created before attachment. Its purpose in VirtuFold remains supporting VM workloads. Guest software may be installed by the user or an automation example; VirtuFold does not thereby offer it as a managed cloud service. The local terminal runs with the owner's host permissions and is not a hosted shell service.

## What belongs in Hearthplane

Hearthplane owns product workflows for managed databases, containers and pods, Kubernetes, App Services, application stacks and container registries, plus broader platform services such as secrets, workload identities and standalone object/file storage. Some are current Hearthplane features and others are planned; its [README](https://github.com/CodeDriveRepeat/Hearthplane#readme) and [roadmap](https://github.com/CodeDriveRepeat/Hearthplane/blob/main/ROADMAP.md) are the source of truth.

VirtuFold should not add equivalent service catalogs, deployment plans or managed-service lifecycle controls. An OS installer library is a VM image workflow; a catalog that provisions databases or application stacks is a Hearthplane workflow.

## Decide where a proposal belongs

- If the user is operating a VM or preparing a resource needed by a VM, evaluate it for VirtuFold.
- If the user is asking the platform to provision and maintain an application, cluster, database or independent cloud service, direct it to Hearthplane.
- Shared design patterns or reusable implementation can support both products, but each keeps its product identity, resource ownership and documented behavior. Do not assume shared credentials, state or compatibility.

The link between the projects is a product boundary, not a migration or integration promise. Removing VM networking, storage, images or recovery from VirtuFold would break its VM workflow and is not the goal.

See [current features](features.md), the [user guides](user/README.md) and the [VM-focused roadmap](../ROADMAP.md).

## Public language

Describe VirtuFold's capabilities, supported file formats and measurable acceptance goals directly. Keep public documentation, UI, issues, pull requests and release descriptions free of competing-product names and comparisons. Preserve required format/protocol identifiers and upstream legal attribution.
