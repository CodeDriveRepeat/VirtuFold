# Terminal / provider preview verification

Implementation: 0.3.7-beta.2 app, VirtuFold provider 0.1.1. This is an initial OpenTofu-first increment, not complete parity with all portal operations.

## Executed locally on Linux x64

- TypeScript/Vite build and dependency notices succeeded.
- Provider `go test ./...` and `go vet ./...` succeeded. Client tests reject non-loopback/redirected connections and redact owner credentials from API errors. Resource tests retain state and block deletion after a backend change.
- Desktop regression suite: 105 unit tests passed, five platform-specific tests skipped; 66 Playwright scenarios passed. Includes terminal opt-in, sample selection, owner-denial feedback, collapse/expand, close confirmation/focus, native PTY execution and ticket reuse rejection.
- OpenTofu **1.13.13** was downloaded from its official release and compared with its published archive checksum. `tests/iac-live.mjs` used the real provider, CLI, service and QEMU disk tools with disposable storage and synthetic ISO-signature media. It exercised init/validate, plan without mutation, VNet/subnet/stopped-VM creation, second-plan convergence, portal CPU drift with `prevent_destroy`, and dependency-ordered teardown that retained an unrelated resource.
- The same opt-in test exercised the rendered browser terminal through a real PTY/WebSocket connection: init, validate, saved plan, apply, no-change plan and destroy of the networking sample. It asserted no browser errors or CSP violations. The test child substitutes `os.homedir()` before importing the service; the real user's VM directories and HOME environment variable are not changed.
- Linux package fixture verified repeatable bytes, staged native PTY execution, included provider/sample paths and failed-preflight output preservation.
- All five translated guides include the terminal workflow and link executable `.tf` examples. Thirty workflow screenshots were captured from the rendered UI using synthetic APIs; hashes and source-file hashes are in `docs/user/images/workflows/capture.json`. These images are documentation examples, not guest qualification evidence.

## Integration and packaging

The provider calls the existing owner-authorized API, including its origin, capability, ownership, storage checks and mutation queue. There is no alternate direct-to-registry mutation path. Its credentials remain in the shell environment rather than `.tf` files or provider state. State is bound to the selected libvirt/direct backend; different hosts/backends require separate workspaces.

Terminal is a real host shell, not a sandbox. Unix root and elevated Windows terminal launches are rejected. Guest console viewing credentials cannot create terminal sessions. Single-use expiring socket tickets, exact origin/host checks, bounded input, connection limits, output backpressure, and PTY cleanup apply. Generated xterm styles use the page's CSP nonce; script protection and the prohibition on arbitrary inline styles remain.

Windows/Linux/macOS packaging copies the provider mirror, sample configurations, dependency notices and original provider source, as well as node-pty's native runtime. A staged-package probe loads that native addon with the staged Node executable and runs a child process. CI builds the provider on each native target. The verification job runs Go checks and the real disposable OpenTofu/browser-terminal acceptance script with a pinned CLI archive digest.

## Limits and unexecuted qualification

- Native Windows and macOS UI/owner-elevation behavior and Linux libvirt provisioning were not executed locally. Build/staging fixtures are not native platform acceptance.
- The provider initially manages stopped BIOS VM definitions with one embedded NIC, VNets and subnets. All definition changes require reviewed replacements. No automatic guest installation/start, imports, snapshots, TPM/UEFI, independent disks/NICs or guest/cloud-init provisioning is exposed as provider resources.
- No installed guest boot was tested by this increment. Terraform CLI compatibility, provider registry publication, signing/notarization and full crash/recovery qualification remain unverified.
- Interrupting a create may retain a resource whose response was lost. There is no name-based adoption or automatic destructive cleanup. Keep state, inspect the portal and resolve retained resources explicitly before retrying. Example VM definitions use `prevent_destroy`.
- OpenTofu is an explicit host prerequisite; it is not silently installed. The provider's local mirror requires the generated Terminal CLI configuration.

Dependency follow-up: provider 0.1.1 pins gRPC 1.83.1 and golang.org/x/net 0.55.0, matching the patched versions reported by the default-branch Dependabot alerts. The real CLI/browser workflow also passed with these updated libraries. Existing preview workspaces must update the provider version and run `tofu init -upgrade`; generated tooling is cleaned so old provider binaries are not distributed.
