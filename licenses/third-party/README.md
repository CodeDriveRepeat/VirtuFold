# Third-party licenses

VirtuFold project code uses Apache-2.0. Included third-party components retain their own licenses and notices, supplied with the installer.

Full license texts for the store component are retained here:

- [MIT](tauri-plugin-store-2.5.1-LICENSE-MIT)
- [Apache-2.0](tauri-plugin-store-2.5.1-LICENSE-APACHE)

The local terminal includes xterm.js 6.0.0, addon-fit 0.11.0 and node-pty 1.1.0 (MIT), with their original license files retained in the locked npm set and staged packages. The VirtuFold provider uses the Terraform Plugin Framework 1.19.0 and framework validators 0.19.0 (MPL-2.0); `tools/PROVIDER_NOTICES.txt` includes the Go module license/notice texts, pinned module identities and source retrieval information. The provider's project source, `go.mod`, `go.sum` and Apache-2.0 license are included in `tools/provider-source`.

Installers include OpenTofu 1.13.13+virtufold.1 under MPL-2.0, together with its license, dependency notices, original source archive, dependency patch and rebuild instructions under `tools/opentofu/`. See the [patch description](../../native/patches/README.md). Native runtime components retain their own licenses and notices.
