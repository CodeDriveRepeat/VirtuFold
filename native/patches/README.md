# OpenTofu dependency patch

`opentofu-1.13.13-dependencies.patch` applies to upstream OpenTofu 1.13.13, commit `2128d3c7da4842278db50c96dc22df2ce578095b`. The builder verifies the original source ZIP SHA-256 before extraction and checks the patch before applying it.

The stock release binary was flagged by govulncheck for known vulnerable dependencies. This patch updates those dependencies and their transitive requirements. It also labels the build `1.13.13+virtufold.1`; the small version-format change preserves the build metadata while keeping normal OpenTofu version constraints compatible. It does not change provisioning or state behavior.

The modified OpenTofu source remains MPL-2.0. Installers include its license, dependency notices, verified original source archive, this complete patch, build provenance and rebuild instructions under `tools/opentofu/`. VirtuFold invokes it as a separate executable. This is VirtuFold's patched distribution, not an official upstream binary.

The candidate workflow scans the resulting executable with govulncheck and runs real OpenTofu VM lifecycle tests using the bundled executable. Native packaging additionally checks that the staged CLI executes and reports the expected version.
