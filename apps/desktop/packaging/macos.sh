#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
brew install qemu dylibbundler
app=stage/Veyra.app/Contents
dir="$app/Resources"
mkdir -p "$app/MacOS" "$dir/qemu/lib" installers
cp -R dist scripts ../../docs/user "$dir/"
cp "$(command -v node)" "$dir/node"
prefix=$(brew --prefix qemu)
cp -R "$prefix/share/qemu" "$dir/qemu/share"
cp "$prefix/bin/qemu-system-x86_64" "$prefix/bin/qemu-img" "$dir/qemu/"
chmod u+w "$dir/qemu/"qemu-*
dylibbundler -od -b -x "$dir/qemu/qemu-system-x86_64" -x "$dir/qemu/qemu-img" -d "$dir/qemu/lib/" -p '@executable_path/lib/'
for binary in "$dir/qemu/lib/"* "$dir/qemu/"qemu-*; do codesign -fs - "$binary"; done
"$dir/qemu/qemu-system-x86_64" --version
"$dir/qemu/qemu-img" --version
"$dir/node" tests/packaged-qemu.mjs "$dir/qemu"
curl -fsSL "https://raw.githubusercontent.com/nodejs/node/v$(node -p process.versions.node)/LICENSE" -o "$dir/Node-LICENSE"
cp "$prefix/COPYING" "$dir/qemu/" || curl -fsSL https://raw.githubusercontent.com/qemu/qemu/master/COPYING -o "$dir/qemu/COPYING"
cat > "$app/MacOS/Veyra" <<'LAUNCH'
#!/bin/sh
cd "$(dirname "$0")/../Resources"
exec ./node scripts/serve.mjs
LAUNCH
chmod +x "$app/MacOS/Veyra"
cat > "$app/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>CFBundleName</key><string>Veyra</string><key>CFBundleExecutable</key><string>Veyra</string><key>CFBundleIdentifier</key><string>org.codedriverepeat.veyra</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleVersion</key><string>0.3.0</string></dict></plist>
PLIST
pkgbuild --root stage --install-location /Applications --identifier org.codedriverepeat.veyra --version 0.3.0 "installers/Veyra-macOS-$(uname -m).pkg"
