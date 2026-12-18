# WS01 / #1: Preliminary research findings
Date: 2026-12-17
Status: desk research only; independent review pending.

QEMU QMP and qcow2 are viable candidates. P0: lifecycle, console, headless, WHPX, qcow2. P1: offline snapshots, import VDI/VMDK/VHDX, networking, UEFI, TPM, guest integration. P2: live state and 3D; GPU passthrough experimental. Pin stable QEMU and machine type; test QMP negotiation, lifecycle, crash recovery, import boot and snapshot restoration. Do not infer WHPX support from generic QEMU features.

## Sources
https://www.qemu.org/docs/master/system/introduction.html
https://www.qemu.org/docs/master/system/images.html
https://www.qemu.org/docs/master/system/whpx.html

## Evidence limitations
Upstream master documentation consulted; stable version not pinned. No native Windows execution, benchmarks, independent agent review or release qualification performed. Keep implementation and release gated.
