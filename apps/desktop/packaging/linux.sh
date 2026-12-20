#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
test -s dist/THIRD_PARTY_NOTICES.txt && test -s dist/LICENSE && test -s dist/NOTICE
version=$(node -p 'JSON.parse(require("fs").readFileSync("package.json")).version')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-(alpha|beta|rc)\.[0-9]+)?$ ]] || { echo "Invalid package version" >&2; exit 1; }
[[ $(uname -m) == x86_64 ]] || { echo "Linux package requires x86_64" >&2; exit 1; }
umask 022
export SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH:-0}
[[ "$SOURCE_DATE_EPOCH" =~ ^[0-9]+$ ]] || exit 1
deb_version=$(echo "$version" | sed -E 's/-(alpha|beta|rc)\./~\1/')
mkdir -p installers
output=$(mktemp -d "$PWD/installers/$version.XXXXXX")
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
app="$stage/opt/virtufold"
mkdir -p "$app" "$stage/DEBIAN" "$stage/usr/share/applications" "$stage/usr/bin" installers
cp -R dist scripts "$app/"
rm -rf "$app/scripts/__pycache__"
cp "$(command -v node)" "$app/node"
cp "$(dirname "$(command -v node)")/../LICENSE" "$app/Node-LICENSE"
cp -R ../../docs/user "$app/help"
cat > "$stage/DEBIAN/control" <<CONTROL
Package: virtufold
Version: $deb_version
Architecture: amd64
Maintainer: CodeDriveRepeat <noreply@github.com>
Depends: libc6 (>= 2.35), libstdc++6, python3, python3-libvirt, iproute2, qemu-system-x86, qemu-utils, libvirt-daemon-system, libvirt-clients, libvirt-daemon-driver-qemu, libvirt-daemon-config-network, virt-viewer, xdg-utils, dnsmasq-base
Description: VirtuFold local virtualization manager
 Browser interface for Linux KVM, virtual networks and virtual disks.
CONTROL
cat > "$stage/usr/bin/virtufold" <<'LAUNCH'
#!/bin/sh
exec /opt/virtufold/node /opt/virtufold/scripts/serve.mjs "$@"
LAUNCH
chmod 755 "$stage/usr/bin/virtufold"
cat > "$stage/usr/share/applications/virtufold.desktop" <<'ENTRY'
[Desktop Entry]
Type=Application
Name=VirtuFold
Icon=computer
Exec=/usr/bin/virtufold
Terminal=false
Categories=System;
ENTRY
find "$stage" -exec touch -h -d "@$SOURCE_DATE_EPOCH" {} +
dpkg-deb --root-owner-group -Zgzip -z6 --build "$stage" "$output/virtufold_${deb_version}_amd64.deb"
