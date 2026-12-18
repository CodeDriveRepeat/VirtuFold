# WS03 / #3: Preliminary research findings
Date: 2026-12-17
Status: desk research only; independent review pending.

TCG is not an upstream guest isolation boundary; accelerated 3D only for trusted guests. QMP is privileged. Require per-VM restricted process, typed allowlisted operations, private QMP, explicit local IPC ACLs and remote rejection, authenticated caller authorization, safe paths and image import, resource limits, sharing off by default, signed updates and rollback. Validate WHPX isolation assumptions and Windows restricted-token compatibility. Negative tests: unauthorized IPC, path escape, cross-VM access, argument injection, resource exhaustion, unsafe fallback.

## Sources
https://www.qemu.org/docs/master/system/security.html
https://learn.microsoft.com/en-us/windows/win32/ipc/named-pipe-security-and-access-rights
https://learn.microsoft.com/en-us/windows/win32/ipc/named-pipes

## Evidence limitations
Upstream master documentation consulted; stable version not pinned. No native Windows execution, benchmarks, independent agent review or release qualification performed. Keep implementation and release gated.
