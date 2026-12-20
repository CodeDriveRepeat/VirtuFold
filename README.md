# Veyra

Veyra is a local virtualization manager with a React browser interface and an ordinary-user Node service. Linux uses system libvirt/QEMU/KVM; Windows/macOS candidate packages bundle direct QEMU. Containers are outside the scope. The old HTML simulator and disconnected Tauri/Slint launch targets are retired.

**Status, 2026-12-20:** 0.3.1-beta.1 is a private unpublished draft. All five hosted source/build jobs passed, but independent platform qualification is **NO-GO for public promotion**. Native Windows Home/Pro Intel/AMD acceptance, clean installation/upgrade/recovery, signing/trust, full accessibility and distribution clearance remain open. Successful builds do not waive these gates.

- [User manuals: English, French, Spanish, Italian and German](docs/user/README.md)
- [Current documentation and evidence](docs/README.md)
- [Developer setup and tests](apps/desktop/README.md)
- [Current architecture](docs/architecture/overview.md)
- [Roadmap and release gates](ROADMAP.md)

From `apps/desktop`, use Node 22.24.0 (`nvm use` if nvm is installed), then `npm ci`, `npm run build`, and `npm start`. Linux requires the host dependencies and libvirt permissions listed in the developer guide. Run the service as your ordinary account, never root. This controls real resources; confirm destructive actions carefully.

Project-owned code uses [Apache-2.0](LICENSE); [third-party terms](licenses/third-party/README.md) remain separate. Veyra remains a provisional private codename pending clearance. Documentation owner: project maintainers; review on each behavior, package, safety or release-state change.
