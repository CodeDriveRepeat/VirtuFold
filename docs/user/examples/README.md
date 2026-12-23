# OpenTofu samples

These configurations use the bundled **VirtuFold provider 0.1.1**, not the public provider registry. Install OpenTofu on your host, restart VirtuFold so its PATH includes `tofu`, then choose **Open terminal → Sample configuration → Start terminal**. The app copies the selected sample into a new persistent workspace and supplies the provider mirror and owner session through environment variables. Do not put that session in `.tf` or `.tfvars` files, logs, version control or shared terminal output.

- **network-only**: a VNet and NAT subnet, usable with direct QEMU or Linux libvirt.
- **network-vm**: the same network plus a stopped BIOS VM. No guest OS is installed automatically. Adjust names and CIDRs before applying another sample so they do not conflict with existing resources.

Each sample workspace includes this README. Use your preferred editor (for example `notepad terraform.tfvars` on Windows, or `nano terraform.tfvars` where installed). In the VM workspace, create `terraform.tfvars` containing a host path, for example:

```hcl
iso_path    = "/home/you/Downloads/linux.iso"
accelerator = "kvm"
```

On Windows use a path such as `C:/Users/you/Downloads/linux.iso` and an available accelerator such as `whpx` or `tcg`. Intel Macs may offer `hvf`; x86-64 guests on Apple Silicon use `tcg`. Use the portal's actual capability results. The accelerator is ignored by libvirt.

```sh
tofu init
tofu fmt
tofu validate
tofu plan -out=lab.plan
tofu apply lab.plan
tofu plan -detailed-exitcode
```

`plan -detailed-exitcode` returns 0 when configuration already matches, 2 for proposed changes and 1 for errors. Review the plan before applying; saved plans and state may contain private configuration. Keep state and `.terraform.lock.hcl` between runs. Never use concurrent workspaces to manage the same resource. Keep each state on its original host and backend; switching between libvirt and direct QEMU is blocked for existing state and requires a separate workspace.

Start the created VM from the portal and complete its OS installation in **Connect**. **Refresh resources** reloads the portal; inventories also refresh while the shell is connected. NAT supplies outbound access; it does not route between subnets. Changing `mode` to `isolated` creates a network requiring static guest addresses with direct QEMU. This provider initially manages BIOS VM definitions, VNets and subnets; snapshots, imports, UEFI/TPM, independent disks/NICs and guest provisioning are not provider resources yet.

All definition changes require replacement. The VM sample sets `prevent_destroy = true` to block accidental replacement/deletion. To remove a disposable lab, shut down its VM in the portal, explicitly remove that lifecycle protection, review `tofu plan -destroy -out=destroy.plan`, then run `tofu apply destroy.plan`. This permanently deletes VM-owned disks, firmware and local snapshots. Dependent VMs must be removed before subnets, then VNets; OpenTofu uses the references above to order this.

If a command fails or the shell disconnects, keep state and refresh the portal before retrying. A failed create can have retained a resource if the response was lost. There is no automatic retry or name-based adoption. Resolve retained resources explicitly in the portal; do not delete unrelated VMs or state files to silence errors. Do not treat local snapshots or state files as off-host VM backups.

The shell runs as your desktop user with access to host files/programs. A workspace is not a sandbox. Guest viewing links cannot authorize terminal access. OpenTofu is a host prerequisite and is not bundled or silently downloaded by VirtuFold. Source development additionally requires `npm run build:provider`; installer builds bundle the compiled provider and these samples.

If you used the preview provider 0.1.0, change `required_providers.virtufold.version` to `0.1.1` and run `tofu init -upgrade` in the same workspace. Keep the state and lock file; do not remove state or recreate the lab to upgrade the provider. Version 0.1.1 includes patched transport/network dependencies and retains the resource schema.
