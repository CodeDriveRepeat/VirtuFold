# OpenTofu dependency patch

`opentofu-1.13.13-dependencies.patch` applies to upstream OpenTofu 1.13.13, commit `2128d3c7da4842278db50c96dc22df2ce578095b`. The builder verifies the original source ZIP SHA-256 before extraction and checks the patch before applying it.

This patch updates dependencies and their transitive requirements to address known vulnerabilities. It also labels the build `1.13.13+virtufold.1`; the small version-format change preserves the build metadata while keeping normal OpenTofu version constraints compatible. Provisioning and state behavior follow upstream OpenTofu.

The modified OpenTofu source remains MPL-2.0. Installers include its license, dependency notices, verified original source archive, this complete patch, build provenance and rebuild instructions under `tools/opentofu/`. VirtuFold invokes it as a separate executable. This is VirtuFold's patched distribution, not an official upstream binary.
