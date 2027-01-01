# OpenTofu automation

These controls require a build containing provider 0.4.0. Older installers retain the terminal-only workflow.

Open **OpenTofu automation** in the sidebar. This uses the installer’s OpenTofu and VirtuFold provider, the same host APIs as the portal, and ordinary OpenTofu configuration, plans, state and dependency ordering. It runs as your desktop account. Review configurations and providers as carefully as other host programs.

## Create and preview a lab

1. Choose a sample: networks, an ISO VM, or the automated two-VM Ubuntu lab. For the Ubuntu lab, enter your SSH **public** key and choose an accelerator supported by your host. For an ISO VM, enter the local ISO path. Software emulation (TCG) is the portable default; KVM, Intel Mac HVF and Windows WHPX require host support.
2. Choose **Open workspace**. It creates a private persistent folder without opening a shell. For Ubuntu, it pins the latest supported LTS image URL and checksum; the image is downloaded and verified during apply. A sample creates new infrastructure; change conflicting names and CIDRs before creating another copy.
3. Choose **Preview changes**. VirtuFold runs `tofu init`, `tofu validate`, then `tofu plan -detailed-exitcode` and saves the binary plan. No VM or network is created. The table distinguishes creates, updates, deletions and replacements; a replacement includes both delete and create. Initialization may download explicitly configured providers and modules.
4. Review the resource actions and operation log. Choose **Apply reviewed plan** and confirm. Only that saved plan is applied. Configuration, variable-file, dependency-lock or saved-plan changes require a fresh preview. OpenTofu rejects a plan against a changed state. Host capacity and the minimum reserve are checked again during resource mutations.
5. Preview again. **No changes needed** means the configuration converged. A repeated apply of unchanged configuration preserves resource identities; it does not create another copy.

![Example saved OpenTofu plan in the VirtuFold workspace](screenshots/opentofu-plan.png)

The Ubuntu lab provisions the OS, account, static networking and HTTP service in two guests. Apply-time readiness resources wait for authenticated, host-key-pinned SSH, successful cloud-init and HTTP checks. The worker’s check also proves access to the web guest over the isolated lab network. A QEMU process alone is not success. Guest checks and the combined deployment check are apply-time gates: an offline or failed guest and an exhausted deployment budget do not prevent a teardown plan. Every creation and start still independently enforces the current reserve.

## What-if changes and editing

Open the displayed workspace in your editor to change `.tf` or `.tfvars` files, then choose **Preview changes** again. This is OpenTofu’s actual change plan. To discard a what-if, restore your configuration and create a fresh preview; an unapplied plan has not deployed infrastructure. VM definition changes currently require replacement, except `running`, which changes power without replacing the VM. Readiness-check changes replace only the check, retaining its VM.

Use **Start terminal** for `tofu fmt`, `tofu output`, state inspection, or other advanced commands. The terminal and managed buttons share the workspace, local provider mirror and state. Native OpenTofu state locks protect both; the app additionally allows one managed operation per workspace. Do not operate on the same infrastructure from separate states. Keep each workspace on its original host and backend.

## Teardown and recovery

Choose **Preview teardown**, review every deletion, then **Apply teardown plan** and confirm. OpenTofu removes only resources tracked in that state and orders VM removal before subnet and VNet removal. A repeated teardown preview reports no changes. Important VMs should use `lifecycle { prevent_destroy = true }`; explicitly remove that protection only when deletion is intended. Shut down ISO guests before teardown. Cloud-image guests shut down gracefully; a shutdown failure retains the VM and state.

**Teardown permanently deletes VM-owned disks, firmware, seed identities and local snapshots. It is not an undo of guest data.** Use the portal’s VM snapshots or independent backups to recover disk contents. Reverting configuration can also propose replacement; always review the plan.

Managed operations continue when this panel or browser tab closes. Keep the VirtuFold manager running; its normal quit action is blocked while an operation is active. Reopen the panel, select the same workspace and choose **Open workspace** to inspect status. Workspaces survive application restarts. Operation histories and plans are retained in `.virtufold-iac`; they can contain private configuration, so keep that folder private along with your state and lock file.

A failed apply can partially complete. Retain state, inspect the inventory and operation log, fix the cause and preview again. Completed resources remain tracked. Failed readiness checks retain their VMs; rerun apply to retry the check. A manager interruption is marked **interrupted**, never successful. Do not force-unlock while any OpenTofu process remains active. A crash or reboot can leave a state lock requiring investigation.

On the direct backend, the provider retries one transport failure only when the manager advertises support for replaying the same operation identity. This replay protection lasts for that manager session; it does not promise exactly-once creation across a manager or host crash. Inspect the portal before retrying an uncertain create; never adopt a same-named resource or delete unrelated resources to conceal an error. The libvirt backend does not automatically retry creates.

## Existing workspaces and scope

New workspaces use provider **0.5.0**. Existing 0.4.0 configurations can update their version pin and run `tofu init -upgrade` without removing state. New readiness defaults can propose rechecking a gate; review the plan and keep running guests available for those checks. Reopening a workspace refreshes its generated provider-mirror path after an application upgrade; customized CLI configurations are preserved and need their mirror path maintained by their owner. In an existing workspace, update the provider version pin and run `tofu init -upgrade`, preserving state and the lock file. Existing provider 0.3 configurations remain supported. For nonblocking cleanup, change `data "virtufold_guest"` gates to `resource "virtufold_guest_ready"` and update references from `data.virtufold_guest` to `virtufold_guest_ready`; change `data "virtufold_host"` to `resource "virtufold_deployment_check"` and update its references too. Review the migration plan: only the new check resources should be added; existing VMs and networks should remain unchanged. The old data sources retain their blocking-read behavior for compatibility.

Managed resources cover BIOS VMs with an embedded system disk and NIC, VNets, subnets, deployment checks and guest readiness. Provider 0.5.0 also manages independent disks/NICs, their attachments and a separate VM power resource on direct QEMU. Automated Ubuntu OS setup requires direct QEMU; libvirt supports the ISO VM and network workflows. Imports, snapshots and advanced firmware remain portal workflows. Embedded-NIC drift is still checked; independent resource NICs are tracked separately. This is local infrastructure management, not a hosted remote-state service or a distributed team lock.

See the [sample configurations](examples/README.md), [host reserve](host-reserve.md) and [VM operations](vm-operations.md).

## Independent devices and ordered power (provider 0.5.0)

Choose **VM with independent disk and NIC (direct QEMU)**, provide an ISO path and choose **Open workspace**. The sample creates a stopped VM, a separately owned data disk and NIC, their attachments, then `virtufold_vm_power`. It defaults to stopped; set `start_vm = true` in your variables and review/apply the plan to boot the installer. The automated two-VM Ubuntu sample uses the same dependency ordering and adds a data disk and independent NIC to web before its first boot.

`virtufold_disk` takes `disk_gib`; its computed `name` is the backend's owned file name. `virtufold_nic` takes `name`, `network_id` and optional `model` (`e1000e`, `virtio-net-pci`, or `rtl8139`), and returns its stable MAC. `virtufold_disk_attachment` uses `vm_id`/`disk_id`; `virtufold_nic_attachment` uses `vm_id`/`nic_id`. Removing an attachment detaches without deleting its device. Deleting a disk resource permanently deletes its contents; use `prevent_destroy` for important disks. Resizing a disk resource currently proposes replacement, not growth.

Use `virtufold_vm_power` with `vm_id`, desired `running` and `depends_on` references to the attachments. Omit `running` from that VM's `virtufold_vm` definition; two resources must not fight over its power. Readiness gates depend on the power resource and set `power_operation_id = virtufold_vm_power.NAME.operation_id` so each successful power change rechecks the newly started guest. Set `enabled = virtufold_vm_power.NAME.running` to record `ready = false` for an intentionally stopped VM; disabling a check for a running or unresolved guest is rejected. During teardown, those dependencies stop the guest before detaching and deleting devices. A failed start taints only the power operation, retaining the VM for repair. Graceful powerdown allows up to two minutes for QEMU to exit; timeout never forces the guest off.

Device attachment/detachment requires a stopped VM. To change attachments on an existing running VM, first apply `running = false` to its power resource, then change/apply the attachments, then set power true and apply again. This release does not promise live device hotplug. An extra cloud-image NIC receives no automatic guest IP configuration; configure it in the guest if it is needed.

Existing labs are not rewritten automatically. Migrate readiness/deployment data sources first if needed; stop affected VMs before adding device attachments. Keep the same VM references and state and review every plan for unexpected replacement. The simpler legacy `virtufold_vm.running` attribute remains supported for configurations without separate power ordering.
