# VirtuFold

VirtuFold is the project name selected on 2026-12-20, replacing the private Veyra codename. “Virtu” suggests virtual computing; “fold” evokes multiple systems within one physical machine. Repository: [CodeDriveRepeat/VirtuFold](https://github.com/CodeDriveRepeat/VirtuFold).

The owner confirmed that there are no users and authorized changing internal identifiers. This is a pre-release rename, with no compatibility aliases or automatic migration of old development state. It does not delete or rename existing host resources.

## Current identifiers

| Surface | Name or location |
|---|---|
| Application / npm package | VirtuFold / `virtufold-desktop-preview` |
| Beta prerelease | `0.3.3-beta.1` |
| Linux package / command / installation | `virtufold` / `/usr/bin/virtufold` / `/opt/virtufold` |
| Linux state | `$XDG_STATE_HOME/virtufold`, or `~/.local/state/virtufold` |
| Direct QEMU VM storage | `~/VMs/VirtuFold` |
| Linux launchers | `virtufold.desktop` |
| Windows installation | `%LOCALAPPDATA%\Programs\VirtuFold` |
| Source Windows / macOS desktop launcher | `VirtuFold.cmd` / `VirtuFold.command` |
| macOS application / bundle identifier | `VirtuFold.app` / `org.codedriverepeat.virtufold` |
| Source macOS login agent | `local.virtufold` |
| Service configuration | `VIRTUFOLD_PORT`, `VIRTUFOLD_SOURCE_REVISION` |
| Local API authentication headers | `X-VirtuFold-Key`, `X-VirtuFold-Token` |
| Browser preferences / session storage | `virtufold-preview-theme` / `virtufold-key` |
| libvirt ownership namespace | `urn:virtufold:local:1` |

Old development Veyra resources are not adopted by VirtuFold. Do not delete resources based on a name prefix. If old development guests are running, use their original manager and exact recorded identities to shut them down and remove them safely. Keep their original state until cleanup is verified. Remove obsolete user launchers through the operating system after stopping the old service; both names use the same default port 1422.

## Documentation, evidence and releases

Current instructions and all five manuals use VirtuFold and describe new candidate filenames. Versioned specifications, historical audits and artifact manifests retain the names actually observed; they are not evidence that a VirtuFold installer was qualified. The existing private Veyra `0.3.1-beta.1` draft and its artifacts remain unchanged. The rename itself did not publish a release. VirtuFold 0.3.2-beta.1 was subsequently published as a beta prerelease in the private repository under the [owner’s qualification waiver](owner-release-decision-2026-12-20.md). Outstanding technical and distribution work remains recorded separately.

Project-owned code remains Apache-2.0. Third-party copyrights, licenses, dependency names and attribution remain intact.

## Naming screen

On 2026-12-20 a preliminary exact-name screen found no Virtufold software product in indexed searches, no results in the official USPTO Wordmark search and zero trademarks in the EUIPO basic search. GoDaddy reported the exact `.com`, `.io` and `.app` available. This is not comprehensive clearance: similar-sounding names, worldwide and unregistered rights remain to be assessed. No domain was purchased or reserved.

Current manual screenshots were refreshed from the released VirtuFold Linux package with real read-only inventory; see the [manual index](user/README.md). Historical audit screenshots remain unchanged in their original records.

Version 0.3.3-beta.1 rebuilds all platform installers with the refreshed five-language manuals and current screenshots. Capture provenance continues to identify the original 0.3.2-beta.1 package that rendered the unchanged interface. The owner requested this new release under the existing qualification waiver.
