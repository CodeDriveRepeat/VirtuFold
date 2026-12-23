# VirtuFold user guides

Choose your language. Each guide follows the same illustrated workflows. Button names stay in English to match the app. Available controls depend on your host and installed components.

- [English](en.md)
- [Français](fr.md)
- [Español](es.md)
- [Italiano](it.md)
- [Deutsch](de.md)

All five guides cover source selection, destination settings and review for VirtualBox/Hyper-V/VMware imports; powered-off snapshot creation, restore and deletion; supported formats, backend limits and recovery precautions.

Workflow images are current rendered English UI examples using synthetic direct-QEMU resources and mocked APIs, not live guest or native migration/restore acceptance evidence. [Capture provenance](images/workflows/capture.json) records source file hashes, viewport and image hashes. Refresh with `node tests/capture-user-guides.mjs` from `apps/desktop` after installing Playwright Chromium. Legacy screenshots outside `images/workflows` are retained as historical native captures.

Installers bundle this directory at `/opt/virtufold/help` on Linux, `<installation>/user` on Windows and `VirtuFold.app/Contents/Resources/user` on macOS. Candidate builds compare every packaged guide and screenshot byte-for-byte with the source tree.

Terminal and OpenTofu: each guide includes the terminal workflow and the complete two-VM lab with OS setup, networking and readiness checks. [Runnable VM and networking samples](examples/README.md) are bundled with the local VirtuFold provider mirror. OpenTofu is bundled. New two-VM workspaces automatically pin the latest supported Ubuntu LTS for verified download on apply.

Version **0.3.8-beta.3** adds dashboard capacity budgets and configurable host reserves. Read [host capacity and minimum reserve](host-reserve.md) before allocating VMs; defaults are 2048 MiB RAM, 0 logical CPUs and 5 GiB disk. The checks preserve headroom at admission time and do not enforce an OS resource quota. See the release page for this beta’s current limits.
