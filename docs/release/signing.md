# Publisher signing and notarization

The **Publisher signing and notarization** workflow (`.github/workflows/sign-installers.yml`) transforms a successful all-platform candidate build into a verified release bundle. Development candidate builds remain unsigned/ad-hoc signed. No account purchase, certificate issuance, cloud access grant or secret provisioning is performed by the workflow.

## What the workflow does

- Accepts only a successful, manually dispatched **Beta candidate installers** run from **the same `main` commit**. Requires all four native artifacts and verifies their source archive, installer digests, versions, platforms and documentation subjects before signing.
- **macOS, Intel and Apple Silicon:** replaces the shell launcher with a native launcher, signs bundled Mach-O code with Developer ID Application and hardened runtime, refreshes runtime integrity metadata, seals the app, and exercises packaged PTY, OpenTofu and QEMU. Link-time object files and debug symbols are resources, not loadable runtime code. Signs the installer with Developer ID Installer, requires Apple notarization status **Accepted**, staples and validates the ticket, checks the installer signature and Gatekeeper assessment, and compares guides extracted from the final package.
- **Windows:** signs the final EXE installer through Microsoft Artifact Signing using OIDC, SHA-256 and an RFC 3161 timestamp. Requires the configured publisher subject, a trusted Authenticode signature and timestamp, and successful SignTool verification. Installs that signed EXE into a temporary directory, checks its guides and exercises the bundled terminal, OpenTofu and QEMU before uninstalling it. The installer signature protects its payload; this workflow does not individually re-sign embedded Windows binaries or replace vendor signatures.
- **Linux and the complete download set:** preserves the verified `.deb`, assembles all four installers, source, illustrated guides and build records, generates final `SHA256SUMS.txt`, and signs that manifest with the publisher's OpenPGP key. This authenticates Linux downloads through the manifest; it does not create an APT repository.
- Uploads `VirtuFold-publisher-release-<source SHA>` only after every platform and manifest check succeeds. It does **not** automatically publish a GitHub release or overwrite immutable releases.

Credentials are available only to signing jobs in the protected `release-signing` environment. Only the Windows signing job can request an OIDC token. Missing configuration, wrong identities, failed notarization, changed payloads or incomplete platforms fail the workflow. Private certificates, API keys and temporary keyrings are kept outside uploaded artifact directories and removed on exit.

The Mac runtime grants JIT permission only to Node and QEMU, and hypervisor permission only to QEMU. It does not disable library validation or grant a blanket unsigned-memory exception. The first credentialed runs must establish that these exact signed runtimes work on both architectures; a certificate-free fixture cannot establish Apple acceptance or native installed guest qualification.

## 1. Create a protected GitHub environment

In [VirtuFold repository settings](https://github.com/CodeDriveRepeat/VirtuFold/settings/environments), create an environment named **`release-signing`**.

- Restrict deployment branches to **`main`**.
- Add trusted required reviewers where your GitHub plan supports them. If you are the only maintainer, do not enable a self-review restriction that leaves nobody able to approve releases.
- Add the environment secrets and variables listed below under **Settings → Environments → release-signing**. Keep signing credentials out of repository-wide secrets so pull-request jobs cannot receive them.

All examples below use the authenticated `gh` CLI on your own computer:

```sh
gh auth status
gh secret set SECRET_NAME --repo CodeDriveRepeat/VirtuFold --env release-signing
gh variable set VARIABLE_NAME --repo CodeDriveRepeat/VirtuFold --env release-signing --body 'public configuration value'
```

`gh secret set` prompts for the secret. Do not paste private keys, certificate passwords or API credentials into chat, issues or source files.

## 2. Apple developer account and certificates

1. Enroll your individual or organization identity in the **Apple Developer Program**. Use the legal publisher identity you want users to see. The account holder or an authorized administrator must create distribution certificates.
2. On a Mac, generate certificate signing requests using Keychain Access and create both **Developer ID Application** and **Developer ID Installer** certificates in the developer account. Install the certificates on the Mac that holds their corresponding private keys.
3. Export both identities, including their private keys, as one password-protected `.p12`. Keep an encrypted offline backup. Do not use an Apple Development, Mac App Distribution or self-signed identity.
4. Create an **App Store Connect team API key** authorized for notarization. Download its `.p8` file and record the key ID and issuer ID. This workflow uses a team key with an issuer ID, not an individual API key or an Apple ID password.
5. Record your ten-character Apple Team ID and the exact certificate identity names, including the team suffix.

Apple environment secrets:

| Secret | Value |
| --- | --- |
| `MACOS_CERTIFICATES_P12_BASE64` | Base64 of the `.p12` containing both Developer ID identities and private keys |
| `MACOS_CERTIFICATES_PASSWORD` | Password protecting that `.p12` |
| `APPLE_NOTARY_KEY_P8_BASE64` | Base64 of the downloaded notarization team API key `.p8` |

Apple environment variables:

| Variable | Example / value |
| --- | --- |
| `APPLE_TEAM_ID` | Your ten-character team ID |
| `MACOS_APPLICATION_IDENTITY` | `Developer ID Application: Your Legal Name (TEAMID1234)` |
| `MACOS_INSTALLER_IDENTITY` | `Developer ID Installer: Your Legal Name (TEAMID1234)` |
| `APPLE_NOTARY_KEY_ID` | App Store Connect API key ID |
| `APPLE_NOTARY_ISSUER_ID` | App Store Connect team API issuer UUID |

Upload file contents directly without displaying them:

```sh
base64 < publisher-identities.p12 | tr -d '\n' | gh secret set MACOS_CERTIFICATES_P12_BASE64 --repo CodeDriveRepeat/VirtuFold --env release-signing
base64 < AuthKey_KEYID.p8 | tr -d '\n' | gh secret set APPLE_NOTARY_KEY_P8_BASE64 --repo CodeDriveRepeat/VirtuFold --env release-signing
gh secret set MACOS_CERTIFICATES_PASSWORD --repo CodeDriveRepeat/VirtuFold --env release-signing
```

The Mac jobs use isolated temporary keychains. If notarization rejects a package, read its Apple log; do not bypass rejection or broaden hardened-runtime exceptions without investigating and retesting.

References: [Developer ID certificates](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/), [Apple notarization](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution/), [notarytool authentication](https://developer.apple.com/documentation/technotes/tn3147-migrating-to-the-latest-notarization-tool), [hardened runtime](https://developer.apple.com/documentation/security/hardened-runtime).

## 3. Windows publisher account and OIDC

1. Create a **Microsoft Artifact Signing** account in an eligible region using a Microsoft cloud subscription. Complete the service's individual or organization identity verification and create a **Public Trust** certificate profile. Check eligibility before purchasing a service; test/private-trust profiles will not pass public publisher verification.
2. Create a Microsoft Entra application/service principal for GitHub signing. Assign only **Artifact Signing Certificate Profile Signer**, scoped to the certificate profile where supported, rather than broad subscription access.
3. Add a federated credential with these exact values:

   | Field | Value |
   | --- | --- |
   | Issuer | `https://token.actions.githubusercontent.com` |
   | Subject | `repo:CodeDriveRepeat/VirtuFold:environment:release-signing` |
   | Audience | `api://AzureADTokenExchange` |

4. Add the following environment variables. No Windows private-key export, client secret or certificate password is needed for this OIDC integration.

| Variable | Value |
| --- | --- |
| `WINDOWS_SIGNING_CLIENT_ID` | Entra application/client ID |
| `WINDOWS_SIGNING_TENANT_ID` | Entra directory/tenant ID |
| `WINDOWS_SIGNING_SUBSCRIPTION_ID` | Subscription containing the signing account |
| `WINDOWS_SIGNING_ENDPOINT` | Regional HTTPS endpoint shown for the account, such as `https://eus.codesigning.azure.net/`; custom hosts, credentials and query strings are rejected |
| `WINDOWS_SIGNING_ACCOUNT` | Artifact Signing account name |
| `WINDOWS_SIGNING_PROFILE` | Public Trust certificate profile name |
| `WINDOWS_PUBLISHER_SUBJECT` | Exact X.509 `Subject` issued by that profile, including punctuation and ordering |

Set the expected publisher from the enrolled identity, not by accepting whichever subject a release happens to produce. The native verification compares it exactly. Signing is not a guarantee of immediate SmartScreen reputation.

References: [Windows signing options and eligibility](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options), [Artifact Signing OIDC setup](https://github.com/Azure/artifact-signing-action/blob/main/docs/OIDC.md), [signing action inputs](https://github.com/Azure/artifact-signing-action), [SignTool verification](https://learn.microsoft.com/en-us/windows/win32/seccrypto/using-signtool-to-verify-a-file-signature).

## 4. Publisher key for Linux and download manifests

Use an existing publisher OpenPGP signing key, or create a dedicated passphrase-protected key on a trusted local computer with GnuPG. For example:

```sh
gpg --quick-generate-key 'Your Publisher <releases@example.com>' ed25519 sign 2y
gpg --list-secret-keys --keyid-format long --fingerprint
```

Use your actual identity and retain an encrypted offline backup and revocation certificate. Record the **full uppercase primary-key fingerprint**, not a short key ID.

| Environment setting | Type | Value |
| --- | --- | --- |
| `RELEASE_GPG_PRIVATE_KEY_ASC` | Secret | ASCII-armored secret-key export, including the signing private key |
| `RELEASE_GPG_PASSPHRASE` | Secret | Key passphrase |
| `RELEASE_GPG_FINGERPRINT` | Variable | Full uppercase primary-key fingerprint |

Upload directly from GnuPG into the environment secret:

```sh
gpg --armor --export-secret-keys YOUR_FULL_FINGERPRINT | gh secret set RELEASE_GPG_PRIVATE_KEY_ASC --repo CodeDriveRepeat/VirtuFold --env release-signing
gh secret set RELEASE_GPG_PASSPHRASE --repo CodeDriveRepeat/VirtuFold --env release-signing
gh variable set RELEASE_GPG_FINGERPRINT --repo CodeDriveRepeat/VirtuFold --env release-signing --body 'YOUR_FULL_UPPERCASE_FINGERPRINT'
```

Publish the public-key fingerprint through a trusted project channel. The bundle contains `publisher-signing-key.asc` and `publisher-key-fingerprint.txt`; those files alone are not independent proof that a new key is trusted. Consumers should compare the fingerprint with the publisher's known fingerprint before importing the key and verifying:

```sh
gpg --show-keys --fingerprint publisher-signing-key.asc
gpg --import publisher-signing-key.asc
gpg --verify SHA256SUMS.txt.asc SHA256SUMS.txt
sha256sum --check SHA256SUMS.txt
```

On macOS, use `shasum -a 256 -c SHA256SUMS.txt` for the checksum check. An APT feed would require separately signed repository metadata; see [Debian package authentication](https://www.debian.org/doc/manuals/debian-handbook/sect.package-authentication.en.html).

## 5. Run the pipeline and publish

1. Finish account enrollment and all **five secrets and thirteen variables** above. Protect `release-signing` before running a signing job.
2. Pick the `main` commit to release. Run **Beta candidate installers**, with scope **all** and source SHA left blank. Let all native package and verification jobs finish successfully.
3. Without changing `main`, run **Publisher signing and notarization** from `main`, supplying that candidate run ID. Approve the protected environment when requested.

```sh
gh workflow run alpha.yml --repo CodeDriveRepeat/VirtuFold --ref main -f scope=all
# Obtain the successful candidate run ID from the Actions page.
gh workflow run sign-installers.yml --repo CodeDriveRepeat/VirtuFold --ref main -f candidate_run_id=YOUR_CANDIDATE_RUN_ID
```

4. Require a successful signing run and download **`VirtuFold-publisher-release-<source SHA>`**. Use this final bundle, not the original candidate or per-platform intermediate artifacts. It includes four installers, source, guides, build/signing records, final checksums, detached manifest signature and public-key information.
5. Verify the manifest signature and checksums. On each native platform verify the publisher, install a downloaded/quarantined package, and qualify the guest workflows required for your release. Automated packaged smoke tests do not establish full native guest installation or host-pressure qualification.
6. Publish all files in the final bundle together, preferably stage a draft first. Use a **new tag** pointing to the exact source commit; existing immutable releases cannot receive replacement signed installers. An installer-only update can use a tag such as `v0.3.8-beta.3+signed.1` while retaining application version `0.3.8-beta.3`.

Signing and notarization change installer bytes. The pipeline generates checksums only after signing/stapling and rejects build or documentation records that refer to a different source or final artifact. Do not reuse the unsigned release's checksum manifest.

## Verification status and maintenance

Credential-free regression tests cover candidate-run restrictions, source/artifact integrity, complete platform sets, final documentation subjects, publisher/notary rejection, launcher argument/exit behavior and a real OpenPGP signature round trip using a disposable key. PowerShell fixtures test signature rejection logic; they do not establish a Windows certificate chain. Native signing, timestamp service integration, Apple acceptance and downloaded installation require the enrolled publisher accounts and actual native runs.

The workflow pins third-party actions to commits. Update those pins through reviewed changes. Track certificate/API-key/key expiration and rotate credentials in the protected environment. Preserve public keys and verification information for previously published releases.
