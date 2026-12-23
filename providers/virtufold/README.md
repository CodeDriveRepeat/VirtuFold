# VirtuFold OpenTofu provider 0.3.0

Source address: `registry.opentofu.org/codedriverepeat/virtufold`. This preview is distributed in VirtuFold's local filesystem mirror; it is not published in that registry. It uses HashiCorp's Terraform Plugin Framework (MPL-2.0) and the normal provider protocol. OpenTofu 1.13.13 was exercised; Terraform CLI compatibility has not been qualified.

From `apps/desktop`, run `npm run build:provider`. Open the app, choose **Open terminal**, select a sample and **Start terminal**. Installer builds include the dependency-patched OpenTofu 1.13.13+virtufold.1; the terminal adds its private tool directory to its own PATH. New two-VM sample workspaces resolve and pin the latest supported Ubuntu LTS without changing existing workspaces. The shell supplies `TF_CLI_CONFIG_FILE`, `VIRTUFOLD_ENDPOINT` and `VIRTUFOLD_TOKEN`; never put session credentials in a Terraform configuration or state file. The provider accepts only an explicit HTTP IPv4 loopback endpoint, refuses redirects and sends the existing service owner/CSRF headers. There is no new remote API or separate backend state registry.

| Resource | Definition fields | Observed fields |
| --- | --- | --- |
| `virtufold_vnet` | `name`, `cidr` | `id`, `backend` |
| `virtufold_subnet` | `name`, `cidr`, `vnet_id`, `mode` (`nat`/`isolated`) | `id`, `backend`, `network_id` |
| `virtufold_vm` | `name`, `cpu` (1–16), `ram_mib` (512–32768), `disk_gib` (1–512), absolute `iso`, `network_id`, optional `accelerator` (default `tcg`) | `id`, `backend`, `power_state` |

`virtufold_subnet.network_id` maps to the correct direct-QEMU/libvirt network identifier. ISO VM creation uses the BIOS profile with one embedded NIC and defaults to stopped. Definition changes require replacement. The optional `running` attribute controls power without replacement; omit it to retain portal-managed power. Use `lifecycle { prevent_destroy = true }` for important guests. ISO guests must be shut down before destroy. Cloud-image guests shut down gracefully during destroy, retaining state on failure. The provider does not adopt existing resources by name, retry creates, or import uncertain state. On interrupted creates, inspect retained resources in the portal before retrying. Existing server capability, overlap, ownership, mutation queue and storage checks remain authoritative.

Samples, prerequisite checks, state/recovery cautions and teardown instructions: [user examples](../../docs/user/examples/README.md).

Validation:

```sh
go test ./...
go vet ./...
# From apps/desktop, after npm run build and npm run build:provider:
VIRTUFOLD_TEST_TOFU=/absolute/path/to/tofu node tests/iac-live.mjs
```

The opt-in acceptance script runs the actual CLI and browser terminal against a disposable direct-QEMU service. It substitutes `os.homedir()` inside that test subprocess before loading the service, leaving the real desktop VM directories untouched; it does not alter the HOME environment variable. It uses synthetic ISO-signature test media, creates a stopped VM and networks, checks plan convergence, drift/protection, and owned-only teardown. It does not boot an installed guest, qualify native Windows/macOS or prove Linux libvirt acceptance.

## Automated OS setup (direct QEMU)

Use `image_url`, `image_sha256`, `ipv4_address` and `cloud_init` instead of `iso`. The image must be a dated official Ubuntu Minimal amd64 QCOW2. The service validates the source, checksum, independent image format, disk size, owned subnet, static address, public key and bounded cloud-init input. Each VM gets an independent disk, NoCloud seed, isolated lab NIC and separate outbound NAT/loopback SSH management NIC. No private provisioning key enters provider state or API inventory.

`cloud_init` supports `hostname`, `ssh_public_key`, optional `username`, `packages`, `commands` and `files`. Values enter OpenTofu configuration/state; never include secrets. Set `running = true` and add a `virtufold_guest` data source with `vm_id`, optional `timeout_seconds` (10–1800), `http_url` and `http_contains`. Outputs: `ready`, `address`, `hostname`, `ssh_host`, `ssh_port`. Guest SSH is host-key pinned; cloud-init warnings/errors fail readiness. HTTP checks accept guest loopback or the lab subnet, refuse redirects and run inside the guest. A failed check retains the VM rather than tainting its creation.

Run the actual two-guest lifecycle with `VIRTUFOLD_TEST_TOFU=/path/to/tofu node tests/iac-guests-live.mjs` from `apps/desktop`. It downloads the pinned base unless `VIRTUFOLD_TEST_IMAGE` points to a predownloaded copy (the hash is still checked). It uses KVM where accessible or TCG, boots/configures both guests, verifies peer HTTP, plan convergence, failure retention and graceful owned-only teardown. This differs from the stopped/synthetic-ISO regression test above. See [complete instructions](../../docs/user/examples/README.md#fully-automated-two-vm-lab).

## Host preflight (provider 0.3.0)

The `virtufold_host` data source checks a complete planned VM set against current host reserves. Its required `vms` list contains `name`, `cpu`, `ram_mib` and `disk_gib`; include image and temporary-copy space in the disk budget. It returns `ready` when checks pass and stops the plan with a diagnostic when resources are insufficient or measurements are unavailable. The [two-VM sample](../../docs/user/examples/two-vm-lab/main.tf) makes its virtual network depend on this check.

Existing names affect capacity estimates only; they do not adopt resources or establish ownership. The service independently checks mutations and startup against current budgets, including sparse disk growth. Configure reserves in **Settings → Minimum host reserve**; defaults are 2048 MiB RAM, 0 logical CPUs and 5 GiB disk. These checks do not impose operating-system quotas. See [host reserve behavior and limits](../../docs/user/host-reserve.md).
