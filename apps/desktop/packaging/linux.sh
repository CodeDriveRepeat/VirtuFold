#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
test -s dist/THIRD_PARTY_NOTICES.txt && test -s dist/LICENSE && test -s dist/NOTICE
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
app="$stage/opt/veyra"
mkdir -p "$app" "$stage/DEBIAN" "$stage/usr/share/applications" "$stage/usr/bin" installers
cp -R dist scripts "$app/"
rm -rf "$app/scripts/__pycache__"
cp "$(command -v node)" "$app/node"
cp "$(dirname "$(command -v node)")/../LICENSE" "$app/Node-LICENSE"
cp -R ../../docs/user "$app/help"
cat > "$stage/DEBIAN/control" <<'CONTROL'
Package: veyra
Version: 0.3.0~alpha1
Architecture: amd64
Maintainer: CodeDriveRepeat <noreply@github.com>
Depends: libc6 (>= 2.35), libstdc++6, python3, python3-libvirt, iproute2, qemu-system-x86, qemu-utils, libvirt-daemon-system, libvirt-clients, libvirt-daemon-driver-qemu, libvirt-daemon-config-network, virt-viewer, xdg-utils, dnsmasq-base
Description: Veyra local virtualization manager
 Browser interface for Linux KVM, virtual networks and virtual disks.
CONTROL
cat > "$stage/usr/bin/veyra" <<'LAUNCH'
#!/bin/sh
exec /opt/veyra/node /opt/veyra/scripts/serve.mjs "$@"
LAUNCH
chmod 755 "$stage/usr/bin/veyra"
cat > "$stage/usr/share/applications/veyra.desktop" <<'ENTRY'
[Desktop Entry]
Type=Application
Name=Veyra
Icon=computer
Exec=/usr/bin/veyra
Terminal=false
Categories=System;
ENTRY
dpkg-deb --root-owner-group -Zgzip -z6 --build "$stage" installers/veyra_0.3.0~alpha1_amd64.deb
