# Automated lab verification

Scope: local Linux x86-64, real OpenTofu 1.13.13, direct QEMU 8.2.2, and dated Ubuntu Minimal 24.04 amd64 image `release-20261211` with SHA-256 `998917f30f02a11770923b651ee0b8526b54096b375981b4b3d1fbf232e59b60`. No user VMs or production data are used. Test subprocesses replace only `os.homedir()` before loading the service; the HOME environment variable remains unchanged.

The new `tests/iac-guests-live.mjs` uses the actual provider and service to:

1. Initialize, validate and plan without creating resources.
2. Create a VNet, isolated subnet and two independently copied cloud-image disks.
3. Boot both VMs, configure accounts/hostnames/static lab networking with cloud-init and enable their systemd HTTP services.
4. Require pinned guest SSH, successful cloud-init and HTTP health. Worker readiness contacts web through the lab subnet.
5. Require a second plan to exit 0, preserve portal-managed power when running is omitted, restore power drift without replacing the worker, and converge again.
6. Inject HTTP timeout and readiness host-key mismatch; require failure while retaining both VM identities and state. Confirm private readiness keys and the owner session never enter state.
7. Gracefully shut down and destroy state-owned resources, retaining an unrelated VNet.

Both KVM and TCG lifecycles passed, including power recovery. The TCG run used Node 26.15.1 and exercised the actual HTTPS image download instead of a prepopulated cache. The existing `tests/iac-live.mjs` also passed its stopped ISO VM lifecycle, CPU drift/protection, owned-only teardown and real browser terminal init/validate/plan/apply/converge/destroy workflow.

Other executed checks: 111 unit tests passed with five existing platform skips; all 66 existing browser scenarios and both new backend-specific sample-selection scenarios passed; Go test/vet passed; Python host/network/settings tests passed (17 cases); macOS command and PowerShell cleanup fixtures passed. The native provider and seed helper cross-compile for Windows amd64 and both macOS architectures; cross-compilation is not native execution. The staged Linux installer loads its own PTY and SSH implementation, runs its compiled seed helper, and is compared against the exact source documentation. All five guides include the new workflow. The 31 screenshots are synthetic rendered UI captures, explicitly separate from actual guest evidence.

Security checks found the prior Go 1.27.1 pin and x/net 0.58.0 needed updates. The provider now requires Go 1.27.5, x/net 0.64.0 and gRPC 1.83.2; govulncheck v1.11.0 reports no reachable vulnerabilities. Production npm audit reports zero advisories. The candidate workflow gates on these checks and executes both real OpenTofu acceptance scripts.

Release limits: automated image setup currently requires direct QEMU; libvirt retains the ISO workflow. Native installed guest qualification on Windows/macOS and publisher signing/notarization remain separate gates. The release prerequisite run `51328965152` passed Windows, Linux and Apple Silicon package checks at commit `d524032`; those artifacts precede this lab and the compiler update and must not be promoted as this release. The Intel job reached its 40-minute limit while Homebrew was compiling its dependency chain, before QEMU; Intel jobs now have a 120-minute build budget with all checks retained. Intel packaging and exact-current-revision installer jobs must still pass before qualification. [Publisher signing requirements](../../release/signing.md) records the standard and missing enrollment/access prerequisites.
