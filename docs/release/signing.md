# Publisher signing

The selected standard is timestamped Authenticode for Windows and Developer ID plus notarization for macOS. No publisher signing credentials are currently configured in this repository. Candidate installers remain explicitly unsigned/ad-hoc signed until the steps below are implemented with an enrolled publisher identity and independently verified. A successful packaging job is not a signed-release qualification.

## Windows

Obtain a public-trust code-signing identity from a commercial CA. Keep its key in a hardware-backed certificate provider or managed signing service, and grant the release environment narrowly scoped signing access. Do not upload private keys or passwords to issues, chat, source or build artifacts. Choose the enrolled publisher's certificate explicitly; never let a build silently choose another installed identity.

Sign the final installer using SignTool with SHA-256 file digest and a trusted RFC 3161 SHA-256 timestamp. Verify it with `signtool verify /pa /all /v` and `Get-AuthenticodeSignature`, checking the expected publisher, certificate chain, timestamp and revocation policy. Check bundled executable signatures/provenance separately and regenerate integrity manifests after any payload signing. Install, launch, open the terminal and deploy/destroy the two-VM lab on a clean ordinary-user Windows host. Signing alone does not establish SmartScreen reputation or native guest qualification.

Reference: [Microsoft SignTool signing guidance](https://learn.microsoft.com/en-us/windows/win32/seccrypto/using-signtool-to-sign-a-file), [timestamping](https://learn.microsoft.com/en-us/windows/win32/seccrypto/time-stamping-authenticode-signatures).

## macOS

Use the enrolled team's **Developer ID Application** identity for executable code and **Developer ID Installer** for the PKG. Sign nested native libraries, Node/native addons, QEMU and both Go tools before sealing the application bundle. Enable the hardened runtime; preserve QEMU hypervisor/JIT and Node JIT requirements through narrowly scoped entitlements, then test the exact signed binaries. The current candidate packaging uses ad-hoc signatures and must not be promoted by signing only the outer installer.

Sign the PKG, submit that exact artifact with `xcrun notarytool submit --wait`, inspect the notary log, and require an accepted result. Staple the ticket and verify with `xcrun stapler validate`, `pkgutil --check-signature` and `spctl --assess --type install`. Regenerate final digests after stapling. Test downloaded/quarantined installation, first launch, native PTY, QEMU guest readiness and teardown independently on Apple Silicon and Intel. Credentials must be supplied through a protected release keychain/signing environment, with cleanup on every exit.

Reference: [Apple notarization](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution), [signature and notarization failures](https://developer.apple.com/documentation/security/resolving-common-notarization-issues).

## Release gate

Retain the exact commit, source archive, final artifact hashes, signature/notary evidence and native installed acceptance results together. Do not report a signed, notarized or fully qualified release while any of those checks are absent. The publisher account enrollment and access grant require the repository owner's account; choosing the standard does not create those credentials or authorize purchasing an account/certificate.
