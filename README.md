# VirtuFold

VirtuFold is a local virtualization manager with a React browser interface and an ordinary-user Node service. Linux uses system libvirt/QEMU/KVM; Windows/macOS candidate packages bundle direct QEMU. Containers are outside the scope. The old HTML simulator and disconnected Tauri/Slint launch targets are retired.

**Status, 2026-12-20:** [VirtuFold 0.3.3-beta.1](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.3-beta.1) is a published beta prerelease in this private repository. The owner waived qualification-based publication holds. This does not change the independent technical assessment or complete outstanding platform/signing checks. See the [owner release decision](docs/owner-release-decision-2026-12-20.md). Earlier private Veyra drafts retain their original artifacts and audit evidence.

- [User manuals: English, French, Spanish, Italian and German](docs/user/README.md)
- [Current documentation and evidence](docs/README.md)
- [Developer setup and tests](apps/desktop/README.md)
- [Current architecture](docs/architecture/overview.md)
- [Roadmap and release gates](ROADMAP.md)

From `apps/desktop`, use Node 22.24.0 (`nvm use` if nvm is installed), then `npm ci`, `npm run build`, and `npm start`. Linux requires the host dependencies and libvirt permissions listed in the developer guide. Run the service as your ordinary account, never root. This controls real resources; confirm destructive actions carefully.

Project-owned code uses [Apache-2.0](LICENSE); [third-party terms](licenses/third-party/README.md) remain separate. VirtuFold passed a preliminary exact-name screen; comprehensive trademark clearance remains open. Documentation owner: project maintainers; review on each behavior, package, safety or release-state change.

The GitHub repository is [CodeDriveRepeat/VirtuFold](https://github.com/CodeDriveRepeat/VirtuFold). See the [rename and pre-release storage changes](docs/branding.md).

This beta rebuild includes the refreshed screenshots and five current manuals inside each installer.
