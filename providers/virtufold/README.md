# VirtuFold OpenTofu provider 0.5.0

Manage VirtuFold VMs, virtual networks and subnets with OpenTofu. The source build supplies provider 0.5.0 through a local filesystem mirror using source address `registry.opentofu.org/codedriverepeat/virtufold`. Use it with the bundled OpenTofu 1.13.13+virtufold.1.

From `apps/desktop`, run `npm run build:provider`. Open the app, choose **Open terminal**, select a sample and **Start terminal**. Installer builds include the dependency-patched OpenTofu 1.13.13+virtufold.1; the terminal adds its private tool directory to its own PATH. New two-VM sample workspaces resolve and pin the latest supported Ubuntu LTS without changing existing workspaces. The shell supplies `TF_CLI_CONFIG_FILE`, `VIRTUFOLD_ENDPOINT` and `VIRTUFOLD_TOKEN`; never put session credentials in a Terraform configuration or state file. The provider connects to the running VirtuFold service over its authenticated local API.

| Resource | Definition fields | Observed fields |
| --- | --- | --- |
| `virtufold_vnet` | `name`, `cidr` | `id`, `backend` |
| `virtufold_subnet` | `name`, `cidr`, `vnet_id`, `mode` (`nat`/`isolated`) | `id`, `backend`, `network_id` |
| `virtufold_vm` | `name`, `cpu` (1–16), `ram_mib` (512–32768), `disk_gib` (1–512), absolute `iso`, `network_id`, optional `accelerator` (default `tcg`) | `id`, `backend`, `power_state` |

`virtufold_subnet.network_id` maps to the correct direct-QEMU/libvirt network identifier. ISO VM creation uses the BIOS profile with one embedded NIC and defaults to stopped. Definition changes require replacement. The optional `running` attribute controls power without replacement; omit it to retain portal-managed power. Use `lifecycle { prevent_destroy = true }` for important guests. ISO guests must be shut down before destroy. Cloud-image guests shut down gracefully during destroy, retaining state on failure. The provider never adopts existing resources by name or imports uncertain state; direct-backend replay is described below. On interrupted creates, inspect retained resources in the portal before retrying.

Samples, prerequisite checks, state/recovery cautions and teardown instructions: [user examples](../../docs/user/examples/README.md).

## Development checks

```sh
go test ./...
go vet ./...
# From apps/desktop, after npm run build and npm run build:provider:
VIRTUFOLD_TEST_TOFU=/absolute/path/to/tofu node tests/iac-live.mjs
```

The opt-in test uses a disposable service to check planning, creation, convergence, drift protection and teardown.

## Automated OS setup (direct QEMU)

Use `image_url`, `image_sha256`, `ipv4_address` and `cloud_init` instead of `iso`. The image must be a dated official Ubuntu Minimal amd64 QCOW2. The service validates the source, checksum, independent image format, disk size, owned subnet, static address, public key and bounded cloud-init input. Each VM gets an independent disk, NoCloud seed, isolated lab NIC and separate outbound NAT/loopback SSH management NIC. No private provisioning key enters provider state or API inventory.

`cloud_init` supports `hostname`, `ssh_public_key`, optional `username`, `packages`, `commands` and `files`. Values enter OpenTofu configuration/state; never include secrets. Set `running = true` and add a `virtufold_guest` data source with `vm_id`, optional `timeout_seconds` (10–1800), `http_url` and `http_contains`. Outputs: `ready`, `address`, `hostname`, `ssh_host`, `ssh_port`. Guest SSH is host-key pinned; cloud-init warnings/errors fail readiness. HTTP checks accept guest loopback or the lab subnet, refuse redirects and run inside the guest. A failed check retains the VM rather than tainting its creation.

Run the actual two-guest lifecycle with `VIRTUFOLD_TEST_TOFU=/path/to/tofu node tests/iac-guests-live.mjs` from `apps/desktop`. It downloads the pinned base unless `VIRTUFOLD_TEST_IMAGE` points to a predownloaded copy (the hash is still checked). It uses KVM where accessible or TCG, boots/configures both guests, verifies peer HTTP, plan convergence, failure retention and graceful owned-only teardown. See [complete instructions](../../docs/user/examples/README.md#fully-automated-two-vm-lab).

## Host preflight (provider 0.4.0)

The `virtufold_host` data source checks a complete planned VM set against current host reserves. Its required `vms` list contains `name`, `cpu`, `ram_mib` and `disk_gib`; include image and temporary-copy space in the disk budget. It returns `ready` when checks pass and stops the plan with a diagnostic when resources are insufficient or measurements are unavailable. The [two-VM sample](../../docs/user/examples/two-vm-lab/main.tf) makes its virtual network depend on this check.

The service checks allocations and startup against current budgets, including sparse disk growth. Configure reserves in **Settings → Minimum host reserve**; defaults are 2048 MiB RAM, 0 logical CPUs and 5 GiB disk. See [host reserve behavior and limits](../../docs/user/host-reserve.md).

## Managed lifecycle (0.4.0)

Use the [OpenTofu workspace guide](../../docs/user/opentofu.md) for saved-plan previews, confirmed apply and teardown, state locking and interruption recovery. `virtufold_deployment_check` validates the combined VM budget during apply; `virtufold_guest_ready` waits for OS/SSH/HTTP readiness during apply. Their reads and deletions do not wait for capacity or a running guest. Readiness failure retains the VM; changing a check replaces only that gate. The ready output records the last successful check, not continuous health. The older data sources remain available for compatibility.

Direct-QEMU requests use the existing manager replay contract and can retry one transport failure with the same operation identity. No name adoption or cross-restart exactly-once guarantee is implied. Deletion now checks ownership and treats an already-absent resource as success. Backend mismatch or incomplete inventory retains state.

## Independent devices and power (0.5.0)

Direct-QEMU resources: `virtufold_disk`, `virtufold_nic`, `virtufold_disk_attachment`, `virtufold_nic_attachment`, and `virtufold_vm_power`. See [the complete device example](../../docs/user/examples/vm-with-devices/main.tf) and [lifecycle, teardown and migration rules](../../docs/user/opentofu.md#independent-devices-and-ordered-power-provider-050). The power resource starts VMs after attachment and gracefully stops them before dependency-ordered teardown. Attachment removal retains the device. Disk deletion destroys its data; use lifecycle protection. Device definitions replace, attachment changes require stopped guests, and resources fail closed for wrong backends or unresolved ownership.
