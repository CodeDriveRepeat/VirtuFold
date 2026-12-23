# VirtuFold releases

[Download installers](https://github.com/CodeDriveRepeat/VirtuFold/releases)

## 0.3.8-beta.3+installers.1 — complete installer set

[Download the complete installer release](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.8-beta.3%2Binstallers.1).

- Adds the Intel Mac installer alongside Windows x64, Linux x64 and Apple Silicon packages.
- Application version remains **0.3.8-beta.3**, using the same application source. The Windows, Linux and Apple Silicon installers are unchanged.
- Includes the illustrated guides, runnable examples, updated checksums and build records for all four platforms.

The original release is immutable, so the complete download set is published as an installer update. Installers are unsigned and macOS packages are not notarized.

## 0.3.8-beta.3 — automated labs and host reserves

- Updated dashboard and resource workflows, with VM import from supported VirtualBox, Hyper-V and VMware files and powered-off snapshot creation, restore and deletion.
- Local terminal with bundled OpenTofu **1.13.13+virtufold.1**, VirtuFold provider **0.3.0**, and runnable VM/network configurations. No separate OpenTofu installation is needed.
- New two-VM workspaces pin the latest supported Ubuntu LTS for verified download. The sample configures guest OS/accounts, static lab networking and services, then checks authenticated SSH and worker-to-web HTTP readiness. Existing workspaces retain their OS pins.
- **Lab Overview → Host capacity** shows remaining deployment budgets. **Settings → Minimum host reserve** defaults to **2048 MiB RAM, 0 logical CPUs and 5 GiB disk**. The two-VM sample checks the complete lab before creating its network; VM allocation and startup recheck resources.
- Storage admission accounts for sparse disk growth and additional copies. Snapshot changes and ISO mounting share the direct-QEMU allocation lock across managers.
- All five illustrated user guides and bundled examples include the updated workflows. [Start with the user guides](docs/user/README.md).

This is a beta release. Capacity checks are point-in-time admission controls, not operating-system reservations or a guarantee against host exhaustion. Automatic guest OS setup requires direct QEMU; libvirt retains the ISO workflow. Source checkpoint chains, TPM state and full source VM configurations are not migrated automatically. Publisher signing/notarization and native installed guest qualification remain separate from package checks. Close VirtuFold before updating and retain independent backups of important guests.

## 0.3.8-beta.2 — bundled OpenTofu and automatic Ubuntu LTS (unreleased)

- Includes OpenTofu 1.13.13+virtufold.1 with security dependency updates, license notices and complete corresponding source. The terminal uses the bundled copy without changing the global PATH.
- New lab workspaces discover and pin the latest supported Ubuntu LTS for automatic verified download on apply. Reconnecting preserves existing workspace pins.
- Manual Ubuntu ISO discovery selects LTS releases. All five guides and workflow screenshots are updated.

The real two-VM lab passed with Ubuntu 26.04.1 LTS under KVM and TCG. Native installer qualification and publisher signing remain separate gates. [Lab instructions](docs/user/examples/README.md#fully-automated-two-vm-lab).

## 0.3.8-beta.1 — automated lab candidate (unreleased)

- OpenTofu provider 0.2.0 adds checksum-pinned Ubuntu image setup, cloud-init, desired power state and guest readiness checks on direct QEMU.
- A two-VM sample configures OS/accounts, static lab networking and HTTP services, checks worker-to-web connectivity, and shuts guests down gracefully during destroy.
- Terminal sample selection, all five user guides and packaged guest-setup tools are updated.
- Go 1.27.5 and patched network dependencies are pinned; reachable Go vulnerability and production npm checks gate the candidate workflow.
- macOS terminal helper permissions and the provider transport dependency are fixed in the release prerequisite PR.

This remains a test candidate. Publisher signing/notarization credentials and native installed guest qualification are separate release gates. Libvirt uses the existing ISO workflow; automatic image setup currently requires direct QEMU. [Lab instructions and recovery](docs/user/examples/README.md#fully-automated-two-vm-lab).

## 0.3.7-beta.2 — local terminal refinement

- Icon-only terminal entry point with an accessible Open terminal label, tooltip, focus and expanded-state styling.
- Local Terminal wording throughout the UI and guides, with refreshed screenshots.
- Provider 0.1.1 updates gRPC and Go network dependencies to patched versions. Generated tooling is rebuilt without stale provider binaries.

Existing provider 0.1.0 workspaces should update the required provider version to `0.1.1` and run `tofu init -upgrade`, retaining their configuration and state. OpenTofu remains a host prerequisite; initial provider coverage and native qualification limits below still apply.

## 0.3.7-beta.1 — OpenTofu preview

- Owner-only local host terminal with persistent workspaces and sample selection.
- Local VirtuFold provider 0.1.0 for stopped BIOS VM definitions, VNets and NAT/isolated subnets.
- OpenTofu plan/apply/state workflows, explicit replacement plans and sample VM destruction protection.
- Runnable networking and VM/network samples, included provider mirror and dependency notices, and updated illustrated guides in five languages.

Install OpenTofu on the host and restart VirtuFold before opening the terminal. This is a host shell under your desktop account, with access to host files and programs. VM definitions start stopped; guest installation remains manual. Provider coverage initially excludes imports, snapshots, UEFI/TPM, independent disks/NICs and guest provisioning. See the [sample instructions and recovery limits](docs/user/examples/README.md).

## 0.3.6-beta.2 — documentation test candidate

- Updated English, French, Spanish, Italian and German user guides with VM import and snapshot creation, restore and deletion.
- Refreshed all 29 workflow screenshots against the current portal, with synthetic example data and capture provenance.
- Candidate packages verify every bundled guide and screenshot against the exact source tree.

Includes the portal UI from 0.3.6-beta.1. These are test candidates; source configuration/TPM migration and native guest qualification limits below still apply. Close VirtuFold before updating and retain independent guest backups.

## 0.3.6-beta.1 — test candidate

- A hybrid cloud-console dashboard: calmer overview cards and icon tiles, with resource blades and command bars for VM management.
- Guided VM import with a final review and navigation safeguards.
- Powered-off snapshot creation, restore and deletion, with clear operation feedback.
- Responsive dark, light and high-contrast themes.

These candidate installers are for UI testing. They include initial standalone VirtualBox/Hyper-V/VMware disk imports; full source configuration, checkpoint-chain and TPM migration remain unsupported. Snapshot and guest-migration qualification limits still apply. Close VirtuFold before updating and keep independent backups of important guests. Existing published installers remain listed below.

## 0.3.5-beta.3

- Linux browser consoles include **Wake display** and **Reconnect console**.
- New libvirt VMs use accurate tablet input. For existing owned VMs, shut down and select **Connect → Update console input (requires shutdown)**.
- The **VirtuFold (QEMU)** launcher includes the same absolute-position pointer support.
- Updated illustrated instructions in five languages.

This update provides a Linux x64 `.deb` installer. Existing VMs and their data are retained. Close VirtuFold before installing the update. Windows users should use [0.3.5-beta.2](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.5-beta.2); Apple Silicon users should use [0.3.5-beta.1](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.5-beta.1). An Intel Mac installer is not included.

## 0.3.5-beta.2

- **Wake display** restores a guest monitor that has gone blank. Use **Reconnect console** if the view stays black after a restart or display change.
- Browser and native consoles use an absolute-position pointer for accurate mouse clicks.
- Simplified documentation and updated illustrated instructions in five languages.

This update provides a Windows x64 installer. Linux and Apple Silicon installers remain available in [0.3.5-beta.1](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.5-beta.1). Existing VM disks, firmware variables and TPM state are retained. Shut down VMs and close VirtuFold before installing the update. The Windows installer is unsigned.

Windows 11 supports Secure Boot and TPM 2.0 storage readiness with the supported Windows runtime. TPM attestation is not supported.

## 0.3.5-beta.1

- VM resource pages and a step-by-step creation wizard.
- Start OS installation immediately after creating a VM.
- Browser consoles and private remote viewing links through SSH.
- Persistent hardware, disks, network interfaces, virtual networks and subnets.
- A separate **VirtuFold (QEMU)** launcher on Linux alongside existing libvirt VMs.
- Persistent virtual TPM support for Linux/macOS direct-QEMU guests.
- Windows 11 with its supported Windows x64 Secure Boot and TPM configuration.
- English, French, Spanish, Italian and German guides with screenshots for every workflow.

This release includes Windows x64, Linux x64 and Apple Silicon installers. An Intel Mac installer is not included. Download only an installer listed in the release assets. Packages may be unsigned. Windows 11 creation on Linux/macOS, native ARM guests, automatic bridge setup, snapshots and VM migration are not included. Host SSH setup on Linux/macOS is separate.

## 0.3.4-beta.1

[Earlier release](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.4-beta.1)
