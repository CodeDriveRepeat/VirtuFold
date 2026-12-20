# Retired Slint experiment

The Cargo entry point now exits with an explicit retirement error. It does not
create disks or start the old empty paused QEMU machine. Use
[apps/desktop](../../apps/desktop/README.md) for real VM management. Existing
experiment metadata/disks are left untouched; they are not silently adopted.
The original source below is retained as a historical research record.

# Slint VM-list and QEMU process spike

Isolated UI/process experiment using Slint `VecModel`. The modal wizard uses a native save dialog and invokes `qemu-img create -f qcow2` to create a sparse virtual disk before saving the VM entry. `dirs` selects the user's config directory and `~/VMs` default disk directory on Windows, Linux and macOS. Serde stores names and disk paths in JSON. QEMU binaries are discovered by platform executable name on `PATH`. Runtime process state resets to Stopped on each launch. Rows update when a QEMU child process starts, exits, or is stopped. QEMU launch still creates only an empty, headless machine paused at reset; saved disks are not attached and no existing libvirt domains are opened.

The host-accelerated button explicitly passes WHPX on Windows, KVM on Linux or HVF on macOS; the separate TCG button always passes `-accel tcg`. Accelerator failure is reported and never retried with TCG, per the v0.2 security draft. macOS is not an approved or qualified target.

Historical build instructions (the entry point is now disabled):

```sh
cd experiments/slint-vm-list
cargo run
```

Requires `qemu-system-x86_64` and `qemu-img` on `PATH`. On Windows, use a QEMU build with WHPX support and both `.exe` files on `PATH`; Windows execution has not been verified. Linux uses rfd's XDG Desktop Portal backend and needs a supported portal provider at runtime. This is not production VM management and does not boot a guest.

Slint licensing and distribution notices remain subject to the project's compliance review.

The spike writes the JSON file directly; a crash during a write could leave it incomplete. Production persistence needs staged atomic replacement, schema migration and recovery behavior.
