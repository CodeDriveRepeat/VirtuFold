# Pinned macOS build sources

`libslirp-4.9.8.tar.gz` is the unmodified upstream source archive used by the existing macOS QEMU build (BSD-3-Clause; license and copyright are inside the archive).

- Upstream: https://gitlab.freedesktop.org/slirp/libslirp/-/archive/v4.9.8/libslirp-v4.9.8.tar.gz
- SHA-256: `8e6419aba575d9b35a188ae3c1f2c4ba5140469100823561122bd890e5b94bae`
- Digest reference: Homebrew/core `a96624b97ecc9b9e113c3ffcfe053fcfcc556fea`, `Formula/lib/libslirp.rb`.
- Recovered byte-for-byte from the successful macOS arm64 candidate in [run 51229878118](https://github.com/CodeDriveRepeat/VirtuFold/actions/runs/51229878118), after the upstream URL returned a differently compressed archive during the documentation rebuild.

The build still checks the original digest before unpacking and includes this source and its notices in the resulting package. Do not replace the archive or accept a new digest merely to bypass a failed download check.
