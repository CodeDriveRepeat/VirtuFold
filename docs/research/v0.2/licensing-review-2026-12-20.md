# Licensing and upstream reuse review — 2026-12-20

Research deliverables for [R07 / #7](https://github.com/CodeDriveRepeat/Veyra/issues/7) and [R15 / #20](https://github.com/CodeDriveRepeat/Veyra/issues/20). The owner approved Apache-2.0 for project-owned code on this date. Root `LICENSE`, `NOTICE`, npm metadata and the local continuation's two project-owned Rust crate manifests record that decision. Third-party code keeps its original terms. This engineering review grants no trademark clearance, native qualification or redistribution approval.

The active application is the Node/React manager. Tauri and Slint are retired experiments in the local continuation; their dependencies are conservatively inventoried separately. This review does not add a simulated runtime, port upstream implementations or change VM behavior.

## Evidence and disposition

- [Exact evaluation artifact inventory](license-audit/artifact-inventory.json): SHA-256 and size of four existing private installers, plus 357 extracted payload files across Linux and two macOS packages. Every unresolved component is explicitly marked uncleared. This is a file inventory, not a complete SPDX SBOM.
- [Locked production npm packages](license-audit/npm-dependencies.json): six packages, exact versions, registry locations, integrity and declared licenses. Full terms are read from the matching installed packages during build. The plugin-store package supplies only SPDX metadata; its full upstream MIT/Apache texts are retained with an exact commit and blob references under [`licenses/third-party`](../../../licenses/third-party/README.md).
- [Selected upstream candidates](license-audit/upstream-reuse.json): immutable revisions, six candidate files, Git blob SHA-1, copyright, license basis, reuse decision and obligations. These are upstream Git object identifiers, distinct from artifact SHA-256.
- Retired experiment metadata: [Tauri](license-audit/retired-tauri-dependencies.json) has 373 locally available external crate declarations and 10 unavailable entries; [Slint](license-audit/retired-slint-dependencies.json) has 544 and 15 respectively. These are license declarations from matching cached Cargo.toml files, not complete license texts or redistribution clearance. The project crate itself is separate.

## Exact artifact findings

Audited the private `apps/desktop/installers/f31a66a` set without executing installers. Linux was extracted with `dpkg-deb`; macOS packages were unpacked through gzip/cpio using 7-Zip. Artifact hashes and every inspected path are in the inventory. The other saved builds and duplicate artifact directories were not substituted for this set.

| Artifact | Payload inspected | Finding |
|---|---|---|
| Linux amd64 `.deb` | 24 files | Node and Node-LICENSE present. Frontend full license texts and project LICENSE/NOTICE absent in this old build. QEMU/libvirt are OS package dependencies, not embedded payloads. |
| macOS Intel `.pkg` | 162 files | Node-LICENSE, QEMU COPYING and EDK2 license material present; complete library/firmware provenance, full notices and source fulfillment are not established. |
| macOS ARM `.pkg` | 171 files | Same unresolved obligations; build script uses unpinned Homebrew QEMU. |
| Windows x64 `.exe` | Not extracted | Exact outer hash/size recorded. innoextract 1.9 rejected the newer loader; no payload-completeness or native-license assertion is made. |

The macOS archives contain additional native dylibs. Filenames alone do not establish exact source revisions or license alternatives. QEMU's root COPYING does not license every included library or firmware image. The Intel script pins QEMU 11.1.4, libslirp 4.9.8 and pixman 0.46.4 source archives with hashes; that does not resolve the other linked dependencies. Windows packaging pins a QEMU installer and SHA-512 but has no complete per-component fulfillment record. ARM's moving formula also prevents a reproducible source mapping.

The active manager does not bundle SQLCipher, a TPM implementation or a guest-tools/VirtIO driver installer. SQLCipher remains a specification selection. These components must be audited when actually introduced; they are not checked off as implemented. User-supplied Windows/other guest media and installed guest software have separate licenses. No commercial SQLCipher dependency is introduced by this change.

## Selected upstream review (R15)

| Upstream pinned revision | Candidate files | License and decision |
|---|---|---|
| WSL `99a666031543363a9147557cf961933567b3cf65` | `src/linux/init/init.cpp`, `src/windows/service/exe/WslCoreVm.cpp` | MIT from root LICENSE; Microsoft copyright headers retained in evidence. Architecture reference only. No init/service code selected for copying or translation. Root NOTICE contains additional third-party obligations. |
| hcsshim `0004f18842477b9473514005ea727e3306746806` | `internal/hcs/system.go`, `hcn/hcnnetwork.go` | Root MIT, copyright 2015 Microsoft; files have no separate SPDX/copyright header. Prefer original Rust bindings to documented HCS/HCN APIs. Go vendor dependencies are outside this selection. |
| WSLg `6942bb534b537302a7a22617261d9274db3cfa37` | `WSLGd/main.cpp` | Explicit MIT file header and Microsoft copyright. Reference only; no WSLg distribution selected. Root MIT is not blanket clearance for Mesa, Weston, FreeRDP or other distribution components. Mesa's separate notice is recorded. |
| WSL2 Linux kernel `973583ffa754d182305783311dfd0635c68f53a5` | `drivers/virtio/virtio_balloon.c` | Explicit GPL-2.0-or-later; copyright 2008 Rusty Russell IBM Corporation. Do not copy or translate into Apache management code. Kernel root COPYING has a syscall exception; that does not relicense the driver. |

Full pinned source/license/notice URLs are in the manifest. Each candidate is **reviewed; not reused**. No selected upstream source or translated implementation is introduced by this change. A source scan of active `src`/`scripts` found no references to the selected implementation symbols. This is not a similarity audit of all historical code.

Any future MIT-derived Rust adaptation must preserve copyright and full MIT terms, list copied/translated files and audit dependencies independently. GPL kernel modifications require a separate compatible distribution and applicable corresponding-source/build/install fulfillment. Communicating with a kernel over normal interfaces is distinct from copying its implementation. Existing Windows-native issues remain open; source review proves neither API availability on Windows Home nor execution of a Windows guest.

## Branding finding

The [official USPTO TSDR record for serial 99644569](https://tsdr.uspto.gov/#caseNumber=99644569&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) was inspected live on 2026-12-20. It reports VEYRA, registration 8482976, registered 2026-10-06, Principal Register, issued and active; owner The Celestial Group. Its goods/services include class 035 consulting and class 042 SaaS/business intelligence and software design/development services. This is an identical-name concern requiring assessment, not a determination of infringement or the scope of enforceable rights.

The project must keep Veyra as a private codename until the owner obtains an informed clearance decision or selects and clears another name. An Apache copyright license grants no trademark rights. A single federal record lookup is not a comprehensive clearance search; see [USPTO guidance](https://www.uspto.gov/trademarks/search/comprehensive-clearance-search-similar-trademarks).

## Implemented remediation and verification

- Owner-approved Apache-2.0 adoption and project attribution, while retaining third-party terms.
- `npm run build` now emits `dist/THIRD_PARTY_NOTICES.txt`, exact `npm-dependencies.json`, project `LICENSE` and `NOTICE`. It validates installed/locked version equality and fails on missing license declarations/text. The set conservatively includes retired Tauri npm dependencies; native dependencies remain separate.
- All three packaging scripts require these notice files before staging. macOS no longer substitutes a moving QEMU master COPYING for a missing installed-runtime license; the build fails until a matching file is supplied.
- Local production build passed on Node 22.24.0. Notice regression test passed for preserved text, missing terms and mismatched versions. All 30 Node tests passed with loopback permission; the restricted sandbox initially blocked four server tests.
- Built a new local Linux `.deb` and inspected its tar payload: all four generated licensing files are included. This package is test output only. Windows/macOS packagers were not executed; shell syntax checks passed for both shell packagers.

The old private installers are not retroactively repaired or approved. No release, deployment, signing, legal clearance or native platform qualification occurred.

## Research closure and remaining acceptance

The original issues requested reviewable research, not production implementation or a release. This review supplies that deliverable, records the license decision, reconciles upstream candidates and names each limitation. Their earlier review checklists mixed research completion with release clearance. Those remaining unchecked release criteria are retained explicitly in [#25 — native license/source fulfillment and branding](https://github.com/CodeDriveRepeat/Veyra/issues/25); they have not been marked passed.

Before redistribution, #25 requires a compatible Windows payload extraction, complete exact native/firmware SBOM and notices, source fulfillment, pinned ARM sources, rebuilt/reinspected artifacts, naming disposition and explicit final approval. The owner controls the naming decision; the packaging maintainer must provide artifact/source evidence; a qualified reviewer must assess unresolved license/trademark questions. Closing #7/#20 closes the research deliverables only.
