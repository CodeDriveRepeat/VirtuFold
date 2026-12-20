#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
test -s dist/THIRD_PARTY_NOTICES.txt && test -s dist/LICENSE && test -s dist/NOTICE
version=$(node -p 'JSON.parse(require("fs").readFileSync("package.json")).version')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-(alpha|beta|rc)\.[0-9]+)?$ ]] || { echo "Invalid package version" >&2; exit 1; }
numeric_version=${version%%-*}
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
mkdir -p installers
output=$(mktemp -d "$PWD/installers/$version.XXXXXX")
if [[ $(uname -m) == x86_64 ]]; then
  # Intel runners lack current QEMU bottles. Reuse the installed GLib toolchain.
  brew install dylibbundler
  prefix="$stage/runtime"
  python3 -m venv "$prefix"
  source "$prefix/bin/activate"
  python -m pip install meson ninja setuptools wheel
  export PKG_CONFIG_PATH="$prefix/lib/pkgconfig:/usr/local/lib/pkgconfig"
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
    unpack https://gitlab.freedesktop.org/slirp/libslirp/-/archive/v4.9.8/libslirp-v4.9.8.tar.gz slirp 8e6419aba575d9b35a188ae3c1f2c4ba5140469100823561122bd890e5b94bae
    unpack https://cairographics.org/releases/pixman-0.46.4.tar.gz pixman d09c44ebc3bd5bee7021c79f922fe8fb2fb57f7320f55e97ff9914d2346a591c
    for lib in slirp pixman; do
      meson setup "$lib-build" "$lib" --prefix="$prefix" --libdir=lib --buildtype=release --default-library=static
      meson install -C "$lib-build"
    done
    unpack https://download.qemu.org/qemu-11.1.4.tar.xz qemu 2ec793f6eb71425797906837e05f7539df2ba580810d5bcfcbb06f2dc9b07458
    cd qemu
    ./configure --prefix="$prefix" --target-list=x86_64-softmmu --disable-download --disable-docs --disable-guest-agent --enable-slirp --enable-cocoa --enable-tcg
    make -j"$(sysctl -n hw.ncpu)" install
    cp COPYING "$prefix/"
  )
else
  brew install qemu dylibbundler
  prefix=$(brew --prefix qemu)
fi
app="$stage/payload/VirtuFold.app/Contents"
dir="$app/Resources"
mkdir -p "$app/MacOS" "$dir/qemu/lib" installers
cp -R dist scripts ../../docs/user "$dir/"
cp "$(command -v node)" "$dir/node"
cp -R "$prefix/share/qemu" "$dir/qemu/share"
cp "$prefix/bin/qemu-system-x86_64" "$prefix/bin/qemu-img" "$dir/qemu/"
chmod u+w "$dir/qemu/"qemu-*
dylibbundler -od -b -x "$dir/qemu/qemu-system-x86_64" -x "$dir/qemu/qemu-img" -d "$dir/qemu/lib/" -p '@executable_path/lib/'
for binary in "$dir/qemu/lib/"* "$dir/qemu/"qemu-*; do codesign -fs - "$binary"; done
"$dir/qemu/qemu-system-x86_64" --version
"$dir/qemu/qemu-img" --version
"$dir/node" tests/packaged-qemu.mjs "$dir/qemu"
curl -fsSL "https://raw.githubusercontent.com/nodejs/node/v$(node -p process.versions.node)/LICENSE" -o "$dir/Node-LICENSE"
# A moving master license cannot establish the terms of the installed runtime.
cp "$prefix/COPYING" "$dir/qemu/"
cat > "$app/MacOS/VirtuFold" <<'LAUNCH'
#!/bin/sh
cd "$(dirname "$0")/../Resources"
exec ./node scripts/serve.mjs
LAUNCH
chmod +x "$app/MacOS/VirtuFold"
cat > "$app/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>CFBundleName</key><string>VirtuFold</string><key>CFBundleExecutable</key><string>VirtuFold</string><key>CFBundleIdentifier</key><string>org.codedriverepeat.virtufold</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleVersion</key><string>$numeric_version</string><key>CFBundleShortVersionString</key><string>$numeric_version</string><key>VirtuFoldVersion</key><string>$version</string></dict></plist>
PLIST
pkgbuild --root "$stage/payload" --install-location /Applications --identifier org.codedriverepeat.virtufold --version "$numeric_version" "$output/VirtuFold-$version-macOS-$(uname -m).pkg"
