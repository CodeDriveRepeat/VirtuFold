# User manuals / Guides utilisateur / Manuales

- [English](en.md)
- [Français](fr.md)
- [Español](es.md)

Screenshots in `images/` are authentic Veyra browser renders with fictional,
intercepted documentation fixtures, not host inventory. The repeatable capture
script is `apps/desktop/tests/manual-screenshots.mjs`. It only reads the application;
all API traffic is intercepted and no host resources are changed. Screenshots use
English interface labels, matching the current interface in all three manuals.

Package documentation describes alpha candidates, not published or signed releases.
Linux uses system libvirt/KVM. Windows/macOS use bundled direct QEMU x86-64 with
TCG only, native guest windows and Offline/Internet (NAT) modes. Custom networks,
secondary disks and temporary workflows are Linux-only. Native Windows/macOS
verification and signing/notarization remain pending. The manuals distinguish
packaged launchers from source-development scripts and explain process-lifetime
limits for direct-QEMU guest tracking. Screenshots illustrate the Linux interface;
they are not evidence of native Windows/macOS qualification.
