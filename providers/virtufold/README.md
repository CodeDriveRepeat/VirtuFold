# VirtuFold OpenTofu provider 0.1.0

Source address: `registry.opentofu.org/codedriverepeat/virtufold`. This preview is distributed in VirtuFold's local filesystem mirror; it is not published in that registry. It uses HashiCorp's Terraform Plugin Framework (MPL-2.0) and the normal provider protocol. OpenTofu 1.13.13 was exercised; Terraform CLI compatibility has not been qualified.

From `apps/desktop`, run `npm run build:provider`. Open the app, choose **Open terminal**, select a sample and **Start terminal**. Install OpenTofu separately and restart the app so `tofu` is on its PATH. The shell supplies `TF_CLI_CONFIG_FILE`, `VIRTUFOLD_ENDPOINT` and `VIRTUFOLD_TOKEN`; never put session credentials in a Terraform configuration or state file. The provider accepts only an explicit HTTP IPv4 loopback endpoint, refuses redirects and sends the existing service owner/CSRF headers. There is no new remote API or separate backend state registry.

| Resource | Definition fields | Observed fields |
| --- | --- | --- |
| `virtufold_vnet` | `name`, `cidr` | `id`, `backend` |
| `virtufold_subnet` | `name`, `cidr`, `vnet_id`, `mode` (`nat`/`isolated`) | `id`, `backend`, `network_id` |
| `virtufold_vm` | `name`, `cpu` (1–16), `ram_mib` (512–32768), `disk_gib` (1–512), absolute `iso`, `network_id`, optional `accelerator` (default `tcg`) | `id`, `backend`, `power_state` |

`virtufold_subnet.network_id` maps to the correct direct-QEMU/libvirt network identifier. VM creation uses the BIOS profile with one embedded NIC and starts stopped. All definition changes require replacement; shutdown and destructive confirmation remain deliberate user actions. Use `lifecycle { prevent_destroy = true }` for important guests. The provider does not automatically stop guests, adopt existing resources by name, retry creates, or import uncertain state. On interrupted creates, inspect retained resources in the portal before retrying. Existing server capability, overlap, ownership, mutation queue and storage checks remain authoritative.

Samples, prerequisite checks, state/recovery cautions and teardown instructions: [user examples](../../docs/user/examples/README.md).

Validation:

```sh
go test ./...
go vet ./...
# From apps/desktop, after npm run build and npm run build:provider:
VIRTUFOLD_TEST_TOFU=/absolute/path/to/tofu node tests/iac-live.mjs
```

The opt-in acceptance script runs the actual CLI and browser terminal against a disposable direct-QEMU service. It substitutes `os.homedir()` inside that test subprocess before loading the service, leaving the real desktop VM directories untouched; it does not alter the HOME environment variable. It uses synthetic ISO-signature test media, creates a stopped VM and networks, checks plan convergence, drift/protection, and owned-only teardown. It does not boot an installed guest, qualify native Windows/macOS or prove Linux libvirt acceptance.
