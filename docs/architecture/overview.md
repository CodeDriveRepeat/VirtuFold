# Proposed architecture
Tauri 2 / React desktop -> authenticated local Rust service -> typed QMP client -> upstream QEMU. WHPX primary, TCG fallback, KVM future. Least privilege, explicit elevation, isolated networking and secure local IPC. No custom hypervisor driver. Validate Windows Home, VBS, graphics and snapshot limitations before implementation.
