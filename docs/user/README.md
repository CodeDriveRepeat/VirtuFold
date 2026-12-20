# User manuals

- [English](en.md)
- [Français](fr.md)
- [Español](es.md)
- [Italiano](it.md)
- [Deutsch](de.md)

Reviewed 2026-12-20. Read the [current documentation status](../README.md) first. These manuals describe [VirtuFold 0.3.3-beta.1](https://github.com/CodeDriveRepeat/VirtuFold/releases/tag/v0.3.3-beta.1), published as a beta prerelease in the private repository under the [owner’s qualification waiver](../owner-release-decision-2026-12-20.md). Publication does not complete the outstanding technical checks. The historical Veyra 0.3.1-beta.1 remains a private unpublished draft with an independent NO-GO recommendation for qualified public promotion. See [branding and pre-release identifiers](../branding.md). The manuals explain candidate behavior, not a signed/qualified release.

Linux uses system libvirt/KVM. Windows/macOS use direct bundled QEMU x86-64, with explicit available accelerator selection (WHPX on Windows x64, HVF on Intel macOS, or TCG). ARM Macs emulate x86 guests through TCG. There is no silent fallback. Guest supervisors allow reconnection after manager restart; Unknown ownership blocks conflicting actions. Native installation, trust and recovery acceptance remain pending. Custom networks, separate data disks and temporary workspaces require Linux.

Screenshots in `images/` were captured on 2026-12-20 from the exact released Linux 0.3.2-beta.1 package, using real libvirt host inventory. They are 1440 × 900 viewport captures with no substituted API responses or image retouching. Capture allowed only GET requests and did not change host resources. Existing lab resource names are retained; the interface branding is VirtuFold. See [capture identity and image hashes](images/capture.json). These are Linux views; Windows/macOS use different capabilities. UI labels remain English in all five manuals.

The 0.3.3-beta.1 installers include all five current manuals and these refreshed screenshots. The previous immutable 0.3.2-beta.1 release retains its original documentation snapshot. The [current source/documentation ZIP](https://github.com/CodeDriveRepeat/VirtuFold/archive/refs/heads/main.zip) is also available. Maintainers own translation parity; review every language whenever behavior, safety wording, labels, filenames or release state changes.

## Refreshing screenshots

Use the released Linux package or build the current frontend first, then start the real service on port 1442 as an ordinary user. From `apps/desktop`, run `VIRTUFOLD_PORT=1442 npm start -- --no-open` in one terminal and `node tests/manual-screenshots.mjs` in another. The [capture script](../../apps/desktop/tests/manual-screenshots.mjs) checks the VirtuFold title and real KVM backend, blocks API mutations and substitutes no responses. Review visible resource names before sharing captures. Update capture metadata and all language descriptions when the views change.

Published release assets are immutable. Version 0.3.3-beta.1 rebuilds installers with the refreshed images instead of altering the previous release.
