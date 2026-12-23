# Cloud Shell and infrastructure as code

Status: OpenTofu-first implementation approved by the product owner. Initial implementation uses a real host terminal and framework-based VirtuFold provider; verification and platform limits are recorded in `verification.md`.

## User workflow

1. Select **Open terminal** in the portal header. A bottom panel opens without losing the current VM or network page; support collapse, resize, keyboard focus and close.
2. Choose **Sample configuration** and copy an example into a user-owned workspace. Show the workspace and selected backend in the panel.
3. Edit the configuration and run validation and a plan. Show which VNet, subnet and VMs would be created or changed.
4. Apply the reviewed configuration explicitly. Stream output, show an exit status, and refresh the existing resource pages after changes.
5. Run the configuration again without creating duplicates. Show useful error output and preserve the workspace and state after partial failure.
6. Remove only resources owned by the selected configuration through a separately confirmed destroy operation. Removing a declaration must not silently delete a guest or its disks.

## Reuse and architecture

- Use xterm.js for terminal rendering and node-pty for a real terminal session; investigate and verify both licenses and supported native package targets before adding them. Use the host's available user shell, with explicit prerequisites when a shell or IaC executable is missing.
- The terminal process runs as the ordinary desktop user. It has that user's host access; a workspace directory is not a sandbox. Explain this when opening a real host shell. Do not expose the shell through VM console viewing links or run a terminal as an administrator/root service.
- Use the thin API client inside the VirtuFold provider. Calls must use the running service and its existing capabilities, validation, ownership checks and `operationQueue`; do not invoke `direct()` separately and bypass service mutation coordination.
- Reuse the loopback/origin checks in `scripts/serve.mjs` and the authenticated, bounded WebSocket lifecycle pattern in `scripts/remote-console.mjs`. Terminal access requires owner authorization, distinct from guest-console sharing. Never send shell input through guest console routes.
- Give the CLI/provider a protected local connection mechanism for the selected service/backend. Native owner credentials currently exist only in memory; do not scrape launch links, weaken authentication, log credentials or require users to paste tokens into scripts.
- Preserve stable resource IDs and state ownership. Names alone are insufficient to adopt, replace or destroy a resource. Re-read current state before mutation, report partial failures accurately, and retain recoverable state.
- Reuse the portal's resource inventory rather than introducing another VM/network inventory UI.

## IaC choices

**OpenTofu/Terraform provider:** prefer this for familiar `.tf` workflows, dependency graphs, plans and persistent state. OpenTofu manages platforms through providers. The existing dmacvicar/libvirt provider covers Linux libvirt resources, but it does not manage VirtuFold's Windows/macOS/direct-QEMU resource registry. A VirtuFold provider must use the authenticated VirtuFold API and implement schema, CRUD/read, stable IDs, state refresh, capability errors and partial failure handling. Do not advertise Terraform compatibility until exercised with the supported CLI versions.

**VirtuFold templates plus CLI scripts:** a smaller first increment can automate the existing operations across backends. If selected, document its actual schema, dependency resolution, state/ownership and repeat-run semantics. Do not label a sequence of unconditional create commands as declarative or idempotent IaC. Do not invent a second general-purpose provisioning engine solely to imitate OpenTofu.

## Samples and documentation

Provide executable, versioned examples for a single VM with NAT; a VNet/subnet with two VMs; a shared isolated network with documented guest-address requirements; and an independent data disk where the backend supports it. Include prerequisite checks, explicit ISO paths/accelerator choices, plan/apply, repeat-run behavior and safe teardown. Network creation does not install an OS, assign addresses on an isolated direct-QEMU subnet, configure guest services or create automatic inter-subnet routing.

Add guides in English, French, Spanish, Italian and German, terminal/workspace screenshots and a **Load sample** action. Keep examples in the installer, pin required tool/provider versions, and verify packaged examples and guides against source. State exactly which examples were executed on each native host; screenshots using mocked APIs do not prove provisioning acceptance.

## Places implementation must reach

- Portal header/panel, themes, responsive layout, accessibility and terminal lifecycle.
- Owner-authorized API/WebSocket handling, subprocess cleanup, bounded output/backpressure, resize/disconnect behavior and service shutdown.
- CLI/provider command entry points, connection discovery, state, resource dependencies and existing backend capability contracts.
- Windows, Linux and both Mac packaging paths, launchers, terminal-native dependencies, licenses/notices and samples.
- Unit/API authorization tests, real CLI/provider tests and Playwright workflows. Verify console viewing links cannot open a shell; validate/plan do not mutate resources; apply and a second apply converge; interruption preserves truthful state; destroy cannot remove unrelated resources; closing a terminal does not silently claim a running apply completed.
- User guides, feature/release documentation, illustrated workflows and exact installed-documentation comparisons.

## Sources checked

- Repository: `apps/desktop/scripts/serve.mjs`, `operations.mjs`, `direct.mjs`, `local-peer.mjs`, `remote-console.mjs`, `capabilities.json`; `apps/desktop/src/main.tsx`.
- https://opentofu.org/docs/language/providers/
- https://github.com/dmacvicar/terraform-provider-libvirt
- https://xtermjs.org/docs/guides/security/

Implementation follows the OpenTofu option. The smaller native-template option is not being built. OpenTofu remains a host prerequisite; installers bundle the local provider mirror, sample configurations, original dependency notices and provider source.
