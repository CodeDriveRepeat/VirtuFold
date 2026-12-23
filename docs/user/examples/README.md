# OpenTofu samples

These configurations use the bundled **VirtuFold provider 0.3.0**, not the public provider registry. OpenTofu 1.13.13+virtufold.1 is included in the installer. Choose **Open terminal → Sample configuration → Start terminal**. The app copies the selected sample into a new persistent workspace and supplies the provider mirror and owner session through environment variables. Do not put that session in `.tf` or `.tfvars` files, logs, version control or shared terminal output.

- **network-only**: a VNet and NAT subnet, usable with direct QEMU or Linux libvirt.
- **two-vm-lab**: two running Ubuntu servers with automatic OS setup, static lab addresses, pinned SSH readiness and an HTTP peer check. Requires direct QEMU; Linux users select **VirtuFold (QEMU)** or start `virtufold --backend=direct`.
- **network-vm**: the same network plus a stopped BIOS VM. No guest OS is installed automatically. Adjust names and CIDRs before applying another sample so they do not conflict with existing resources.

Each sample workspace includes this README. Use your preferred editor (for example `notepad terraform.tfvars` on Windows, or `nano terraform.tfvars` where installed). In the **network-vm** ISO workspace, create `terraform.tfvars` containing a host path, for example:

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

For **network-vm**, start the created VM from the portal and complete its OS installation in **Connect**. **Refresh resources** reloads the portal; inventories also refresh while the shell is connected. NAT supplies outbound access; it does not route between subnets. Changing `mode` to `isolated` creates a network requiring static guest addresses with direct QEMU. This provider initially manages BIOS VM definitions, VNets and subnets; snapshots, imports, UEFI/TPM, independent disks/NICs are not provider resources yet.

All definition changes require replacement. The VM sample sets `prevent_destroy = true` to block accidental replacement/deletion. To remove a disposable lab, shut down its VM in the portal, explicitly remove that lifecycle protection, review `tofu plan -destroy -out=destroy.plan`, then run `tofu apply destroy.plan`. This permanently deletes VM-owned disks, firmware and local snapshots. Dependent VMs must be removed before subnets, then VNets; OpenTofu uses the references above to order this.

If a command fails or the shell disconnects, keep state and refresh the portal before retrying. A failed create can have retained a resource if the response was lost. There is no automatic retry or name-based adoption. Resolve retained resources explicitly in the portal; do not delete unrelated VMs or state files to silence errors. Do not treat local snapshots or state files as off-host VM backups.

The shell runs as your desktop user with access to host files/programs. A workspace is not a sandbox. Guest viewing links cannot authorize terminal access. The terminal uses the bundled OpenTofu without changing the host’s global PATH. Installer builds verify its pinned upstream source archive, apply the recorded dependency patch and include its license, dependency notices and source references. Source development additionally requires `npm run build:provider`; installer builds bundle the compiled provider and these samples.

If you used the preview provider 0.1.x or 0.2.x, change `required_providers.virtufold.version` to `0.3.0` and run `tofu init -upgrade` in the same workspace. Keep the state and lock file; do not remove state or recreate the lab to upgrade the provider. Version 0.3.0 adds the `virtufold_host` preflight data source, retaining optional cloud-image OS setup, desired power state, guest readiness and existing ISO configurations.

## Fully automated two-VM lab

Choose **Two VMs: OS setup and checks (direct QEMU)** in the terminal sample selector. Create `terraform.tfvars` with your administrator **public** key and an available accelerator:

```hcl
ssh_public_key = "ssh-ed25519 AAAA... your-public-key"
accelerator    = "kvm"
```

Use `whpx` on supported Windows hosts, `hvf` on Intel Macs, or `tcg` for software emulation (including x86-64 guests on Apple Silicon). The default lab requests four vCPUs and about 2 GiB guest RAM, two 8 GiB virtual disks and a separate base-image download (size varies by release); software emulation takes longer. New terminal sample workspaces discover the latest supported LTS using [Ubuntu’s LTS metadata](https://changelogs.ubuntu.com/meta-release-lts), select its newest dated Minimal amd64 release build, and save the image URL and published SHA-256 in `ubuntu-lts.auto.tfvars.json`. Apply automatically downloads, verifies and caches those bytes. To deliberately upgrade, edit that pin file and review the VM replacement plan before applying. Reconnecting keeps the existing pin; it never upgrades the OS or replaces existing VMs. If discovery fails, no new sample workspace is created. Existing workspaces remain usable with cached images and their original configuration. Internet access is required for discovery and the first download. The standalone source sample retains a known Ubuntu 24.04 default for reproducible/offline preparation; its image variables can be explicitly overridden. Images are downloaded separately, never bundled with VirtuFold. Cached bases are checked again and copied into independent VM disks.

Run the init/validate/plan/apply commands above. Apply installs the OS from the cloud image, uses cloud-init to create your administrator account and SSH access, sets the `web` and `worker` hostnames and static addresses `10.70.1.30`/`.31`, and enables a small Python HTTP service. Both guests share the isolated lab subnet; each has a separate per-VM NAT management NIC for outbound access. Lab subnets must not overlap the reserved per-VM management range `10.0.2.0/24`. That NIC's SSH endpoint is bound to host loopback on an OS-assigned port. This is not automatic routing between subnets.

The `virtufold_guest` data sources require the generated guest SSH host key to match, cloud-init to finish successfully, and HTTP to return the expected text. Worker readiness also verifies access to web across the lab subnet. `tofu output lab` shows ready/address/hostname and the local SSH endpoint. Connect using your corresponding administrator private key with your SSH client; private keys are never placed in `.tf` files or state by VirtuFold. The host creates a separate private readiness identity in the protected VM folder. Keep the VM folder and its seed/keys together; missing identities block start rather than silently regenerate trust.

`cloud_init` accepts a hostname, administrator public key, optional username, package names, guest commands and text files. Commands run as root **inside the guest**. Configuration and state retain these values, so do not include secrets. Configuration changes replace the VM and delete its disk when the replacement is approved. Add `prevent_destroy` for important guests. Only `running` can change without replacement; omitting it preserves portal-managed power and new VMs start stopped. Readiness data sources require their VM to be running, so remove those checks from a configuration intended to leave guests stopped.

A readiness failure retains the VM and state for inspection; it does not recreate the guest. Use the portal console and guest cloud-init/systemd logs to fix the cause, then re-run apply. Do not bypass a host-key mismatch or delete state. Review `tofu plan -destroy -out=destroy.plan` and apply it to remove a disposable lab; cloud-image VMs shut down gracefully first. If readiness prevents a destroy plan, use `tofu plan -destroy -refresh=false -out=destroy.plan`, inspect every proposed deletion, then apply it. Shutdown failure preserves the VM and state for recovery. Destroy permanently removes VM-owned disks, seed media, readiness identities and local snapshots; verified cached base images remain reusable.

Automated OS setup is currently implemented for the direct-QEMU backend and the pinned Ubuntu amd64 image family. Libvirt retains the ISO workflow; Windows/macOS native guest acceptance is separate from packaging checks. Terraform CLI has not been qualified; the tested CLI is the bundled OpenTofu 1.13.13+virtufold.1.

The two-VM sample checks the combined CPU, RAM and storage budget with `data.virtufold_host.lab` before creating its virtual network. Existing VMs are included in budget estimates; creation and startup independently recheck current resources. Configure the minimum host reserve in **Settings**. See [host capacity and reserve](../host-reserve.md) for defaults, sparse disk accounting and limitations.
