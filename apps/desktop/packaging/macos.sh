#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -s) == Darwin ]] || { echo "Build macOS packages on a Mac." >&2; exit 1; }
[[ $(node -p process.versions.node) == 26.15.1 ]] || { echo "Use the pinned Node 26.15.1 runtime." >&2; exit 1; }
test -s dist/THIRD_PARTY_NOTICES.txt && test -s dist/LICENSE && test -s dist/NOTICE
test -s tools/PROVIDER_NOTICES.txt || { echo "Run npm run build:provider before packaging." >&2; exit 1; }
# Homebrew's newer Python must not collide with the hosted Intel runner's aliases.
if [[ "${CI:-}" == true && $(uname -m) == x86_64 ]]; then
  prefix=$(brew --prefix)
  if brew list --versions python@3.14 >/dev/null 2>&1; then brew unlink python@3.14; fi
  for name in idle3 idle3.15 pip3 pip3.15 pydoc3 pydoc3.15 python3 python3.15 python3-config python3.15-config; do
    link="$prefix/bin/$name"
    if [[ -L "$link" && "$(/usr/bin/python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$link")" == /Library/Frameworks/Python.framework/Versions/3.15/* ]]; then
      echo "Removing hosted-runner Python alias: $link"
      unlink "$link"
    fi
  done
fi
sources="$PWD/../../native/sources"
version=$(node -p 'JSON.parse(require("fs").readFileSync("package.json")).version')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-(alpha|beta|rc)\.[0-9]+)?$ ]] || { echo "Invalid package version" >&2; exit 1; }
numeric_version=${version%%-*}
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
mkdir -p installers
output=$(mktemp -d "$PWD/installers/$version.XXXXXX")
if [[ -n "${VIRTUFOLD_MACOS_QEMU_PREFIX:-}" ]]; then
  prefix="$VIRTUFOLD_MACOS_QEMU_PREFIX"
  brew install dylibbundler swtpm
else
  # Build the pinned release on both architectures; bottle metadata can lag.
  brew install dylibbundler swtpm pkgconf glib
  prefix="$stage/runtime"
  python3 -m venv "$prefix"
  source "$prefix/bin/activate"
  python -m pip install meson==1.12.0 ninja qemu.qmp==0.0.6 pycotap==1.3.1 setuptools wheel
  export PKG_CONFIG_PATH="$prefix/lib/pkgconfig:$(brew --prefix)/lib/pkgconfig"
  pkg-config --modversion glib-2.0
  (
    mkdir "$stage/build"
    cd "$stage/build"
    # Source checksums from Homebrew/core a96624b97ecc9b9e113c3ffcfe053fcfcc556fea
    unpack() {
      curl -fLsS --retry 3 "$1" -o "$2.tar"
      echo "$3  $2.tar" | shasum -a 256 -c -
      mkdir "$2"
      tar xf "$2.tar" -C "$2" --strip-components=1
    }
    unpack "file://$sources/libslirp-4.9.8.tar.gz" slirp 8e6419aba575d9b35a188ae3c1f2c4ba5140469100823561122bd890e5b94bae
    unpack https://cairographics.org/releases/pixman-0.46.4.tar.gz pixman d09c44ebc3bd5bee7021c79f922fe8fb2fb57f7320f55e97ff9914d2346a591c
    for lib in slirp pixman; do
      meson setup "$lib-build" "$lib" --prefix="$prefix" --libdir=lib --buildtype=release --default-library=static
      meson install -C "$lib-build"
    done
    # QEMU 11.2.0 release signature verified against the upstream-published
    # CEACC9E15534EBABB82D3FA03353C9CEF108B584 fingerprint on 2026-12-21.
    unpack https://download.qemu.org/qemu-11.2.0.tar.xz qemu baae6eac4a6dbeffaff194e23f0fe7f72514480071bb2d0f0e9b70c3b4aaded5
    cd qemu
    ./configure --prefix="$prefix" --target-list=x86_64-softmmu --disable-download --disable-docs --disable-guest-agent --enable-slirp --enable-cocoa --enable-tcg --enable-tpm
    make -j"$(sysctl -n hw.ncpu)" install
    cp COPYING "$prefix/"
    mkdir -p "$prefix/sources" "$prefix/licenses/libslirp" "$prefix/licenses/pixman"
    cp ../qemu.tar "$prefix/sources/qemu-11.2.0.tar.xz"
    cp ../slirp.tar "$prefix/sources/libslirp-4.9.8.tar.gz"
    cp ../pixman.tar "$prefix/sources/pixman-0.46.4.tar.gz"
    for license in ../slirp/COPYRIGHT ../slirp/COPYING ../slirp/LICENSE; do if [[ -f "$license" ]]; then cp "$license" "$prefix/licenses/libslirp/"; fi; done
    for license in ../pixman/COPYING ../pixman/LICENSE; do if [[ -f "$license" ]]; then cp "$license" "$prefix/licenses/pixman/"; fi; done
  )
fi
[[ $("$prefix/bin/qemu-system-x86_64" --version | head -1) == *"version 11.2.0"* ]] || { echo "Select the pinned QEMU 11.2.0 runtime; a different Homebrew version requires an explicit update and validation." >&2; exit 1; }
tpm_prefix=$(brew --prefix swtpm)
app="$stage/payload/VirtuFold.app/Contents"
dir="$app/Resources"
mkdir -p "$app/MacOS" "$dir/qemu/lib" installers
cp -R dist scripts tools ../../docs/user "$dir/"
mkdir -p "$dir/node_modules"
node scripts/stage-runtime.mjs "$dir"
cp "$(command -v node)" "$dir/node"
cp -R "$prefix/share/qemu" "$dir/qemu/share"
cp "$prefix/bin/qemu-system-x86_64" "$prefix/bin/qemu-img" "$dir/qemu/"
cp "$tpm_prefix/bin/swtpm" "$tpm_prefix/bin/swtpm_setup" "$dir/qemu/"
cp "$tpm_prefix/share/licenses/swtpm/LICENSE" "$dir/qemu/swtpm-LICENSE" 2>/dev/null || cp "$tpm_prefix/COPYING" "$dir/qemu/swtpm-LICENSE"
chmod u+w "$dir/qemu/"qemu-* "$dir/qemu/swtpm" "$dir/qemu/swtpm_setup"
dylibbundler -od -b -x "$dir/qemu/qemu-system-x86_64" -x "$dir/qemu/qemu-img" -x "$dir/qemu/swtpm" -x "$dir/qemu/swtpm_setup" -x "$dir/node" -d "$dir/qemu/lib/" -p '@rpath/'
# Remove build-machine search paths before adding package-local paths.
for binary in "$dir/qemu/lib/"* "$dir/qemu/"qemu-* "$dir/qemu/swtpm" "$dir/qemu/swtpm_setup" "$dir/node"; do
  while IFS= read -r runtime_path; do
    install_name_tool -delete_rpath "$runtime_path" "$binary"
  done < <(otool -l "$binary" | awk '/cmd LC_RPATH/ {inside=1;next} inside && $1 == "path" {print $2;inside=0}')
done
for binary in "$dir/qemu/lib/"*; do install_name_tool -add_rpath '@loader_path' "$binary"; done
# Executables and libraries share @rpath dependencies without requiring Homebrew.
for binary in "$dir/qemu/"qemu-* "$dir/qemu/swtpm" "$dir/qemu/swtpm_setup"; do
  install_name_tool -add_rpath '@executable_path/lib' "$binary"
done
install_name_tool -add_rpath '@executable_path/qemu/lib' "$dir/node"
cat > "$stage/hypervisor.plist" <<'ENTITLEMENTS'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>com.apple.security.hypervisor</key><true/></dict></plist>
ENTITLEMENTS
for binary in "$dir/qemu/lib/"* "$dir/qemu/qemu-img" "$dir/qemu/swtpm" "$dir/qemu/swtpm_setup" "$dir/node" "$dir/tools/virtufold-seed" "$dir/tools/opentofu/tofu" "$dir/tools/providers/registry.opentofu.org/codedriverepeat/virtufold/0.5.0/darwin_$(uname -m | sed 's/x86_64/amd64/')/terraform-provider-virtufold_v0.5.0"; do codesign -fs - "$binary"; done
for addon_dir in "$dir/node_modules/node-pty/prebuilds/darwin-$(uname -m | sed 's/x86_64/x64/')" "$dir/node_modules/node-pty/build/Release" "$dir/node_modules/node-pty/build/Debug" "$dir/node_modules/ssh2/lib/protocol/crypto/build"; do
  if [[ -d "$addon_dir" ]]; then
    while IFS= read -r -d '' addon; do codesign -fs - "$addon"; done < <(find "$addon_dir" -type f \( -name '*.node' -o -name 'spawn-helper' \) -print0)
  fi
done
"$dir/node" tests/packaged-shell.mjs "$dir"
codesign -fs - --entitlements "$stage/hypervisor.plist" "$dir/qemu/qemu-system-x86_64"
"$dir/qemu/qemu-system-x86_64" --version
"$dir/qemu/qemu-img" --version
"$dir/qemu/swtpm" --version
"$dir/qemu/swtpm_setup" --version
"$dir/node" tests/packaged-qemu.mjs "$dir/qemu"
curl -fsSL "https://raw.githubusercontent.com/nodejs/node/v$(node -p process.versions.node)/LICENSE" -o "$dir/Node-LICENSE"
# Retain Homebrew component identities and available installed license texts.
mkdir -p "$dir/qemu/licenses"
components=(glib swtpm)
while IFS= read -r formula; do components+=("$formula"); done < <(brew deps --formula glib swtpm)
brew info --json=v2 "${components[@]}" > "$dir/qemu/homebrew-components.json"
for formula in "${components[@]}"; do
  component=$(brew --prefix "$formula")
  if [[ -d "$component" ]]; then
    while IFS= read -r -d '' license; do
      relative=${license#"$component"/}
      mkdir -p "$dir/qemu/licenses/$formula/$(dirname "$relative")"
      cp "$license" "$dir/qemu/licenses/$formula/$relative"
    done < <(find -H "$component" -maxdepth 3 -type f \( -iname 'LICENSE*' -o -iname 'COPYING*' -o -iname 'NOTICE*' \) -print0)
  fi
done
# A moving master license cannot establish the terms of the installed runtime.
cp "$prefix/COPYING" "$dir/qemu/"
if [[ -d "$prefix/sources" ]]; then cp -R "$prefix/sources" "$dir/qemu/"; fi
if [[ -d "$prefix/licenses" ]]; then cp -R "$prefix/licenses/." "$dir/qemu/licenses/"; fi
"$dir/node" scripts/posix-runtime.mjs "$dir/qemu"
cat > "$app/MacOS/VirtuFold" <<'LAUNCH'
#!/bin/sh
cd "$(dirname "$0")/../Resources"
exec ./node scripts/serve.mjs "$@"
LAUNCH
chmod +x "$app/MacOS/VirtuFold"
cp packaging/VirtuFold.icns "$app/Resources/VirtuFold.icns"
cat > "$app/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>CFBundleIconFile</key><string>VirtuFold.icns</string><key>CFBundleName</key><string>VirtuFold</string><key>CFBundleExecutable</key><string>VirtuFold</string><key>CFBundleIdentifier</key><string>org.codedriverepeat.virtufold</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleVersion</key><string>$numeric_version</string><key>CFBundleShortVersionString</key><string>$numeric_version</string><key>VirtuFoldVersion</key><string>$version</string></dict></plist>
PLIST
pkgbuild --root "$stage/payload" --install-location /Applications --identifier org.codedriverepeat.virtufold --version "$numeric_version" "$output/VirtuFold-$version-macOS-$(uname -m).pkg"
