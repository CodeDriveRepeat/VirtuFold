# WS02 / #2: Preliminary research findings
Date: 2026-12-17
Status: desk research only; independent review pending.

WHPX documented on x64 and ARM64; Windows Hypervisor Platform feature required. Windows Home remains unverified. Native matrix: Home/Pro Intel/AMD, Secure Boot and VBS enabled, WSL2 coexistence, standard user. Capture OS build, CPU, feature state, QEMU version, accelerator initialization, guest boot and shutdown logs. Never disable security mitigations; no silent TCG fallback. ARM64 deferred.

## Sources
https://www.qemu.org/docs/master/system/whpx.html
https://www.qemu.org/docs/master/about/build-platforms.html

## Evidence limitations
Upstream master documentation consulted; stable version not pinned. No native Windows execution, benchmarks, independent agent review or release qualification performed. Keep implementation and release gated.
