# User manuals

- [English](en.md)
- [Français](fr.md)
- [Español](es.md)
- [Italiano](it.md)
- [Deutsch](de.md)

Reviewed 2026-12-20. Read the [current documentation status](../README.md) first. These manuals describe [VirtuFold 0.3.2-beta.1](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.2-beta.1), published as a beta prerelease in the private repository under the [owner’s qualification waiver](../owner-release-decision-2026-12-20.md). Publication does not complete the outstanding technical checks. The historical Veyra 0.3.1-beta.1 remains a private unpublished draft with an independent NO-GO recommendation for qualified public promotion. See [branding and pre-release identifiers](../branding.md). The manuals explain candidate behavior, not a signed/qualified release.

Linux uses system libvirt/KVM. Windows/macOS use direct bundled QEMU x86-64, with explicit available accelerator selection (WHPX on Windows x64, HVF on Intel macOS, or TCG). ARM Macs emulate x86 guests through TCG. There is no silent fallback. Guest supervisors allow reconnection after manager restart; Unknown ownership blocks conflicting actions. Native installation, trust and recovery acceptance remain pending. Custom networks, separate data disks and temporary workspaces require Linux.

Screenshots in `images/` predate the rename and retain the Veyra branding. They are authentic browser renders with fictional intercepted documentation fixtures, not real host inventory or qualification evidence. [Repeatable capture script](../../apps/desktop/tests/manual-screenshots.mjs). UI labels remain English in all five manuals; translations do not imply UI localization or screen-reader conformance.

Italian/German manuals are new source documentation. All three packaging scripts copy the complete `docs/user` directory, so future builds include them automatically. Existing verified draft installers have not been rebuilt or replaced by this change. Maintainers own translation parity; review every language whenever behavior, safety wording, labels, filenames or release state changes.
