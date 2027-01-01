#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
test -s dist/THIRD_PARTY_NOTICES.txt && test -s dist/LICENSE && test -s dist/NOTICE
test -s tools/PROVIDER_NOTICES.txt || { echo "Run npm run build:provider before packaging." >&2; exit 1; }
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
cp -R dist scripts tools "$app/"
runtime_dependencies=''
if [[ -n "${VIRTUFOLD_PACKAGE_RUNTIME:-}" ]]; then
  test -x "$VIRTUFOLD_PACKAGE_RUNTIME/qemu-system-x86_64"
  test -f "$VIRTUFOLD_PACKAGE_RUNTIME/virtufold-runtime.json"
  node -e 'const fs=require("fs");const m=JSON.parse(fs.readFileSync(process.argv[1]+"/virtufold-runtime.json"));if(m.platform!=="linux"||m.arch!=="x64"||m.qemuVersion!=="11.2.0"||m.windows11InstallationVerified!==false)throw Error("Select the matching Linux runtime");' "$VIRTUFOLD_PACKAGE_RUNTIME"
  cp -R "$VIRTUFOLD_PACKAGE_RUNTIME" "$app/qemu"
  mkdir -p "$stage/debian"
  printf 'Source: virtufold\n\nPackage: virtufold\nArchitecture: any\nDescription: VirtuFold\n' > "$stage/debian/control"
  runtime_dependencies=$(cd "$stage" && dpkg-shlibdeps -O -e "$app/qemu/qemu-system-x86_64" -e "$app/qemu/qemu-img" | sed -n 's/^shlibs:Depends=//p')
  rm "$stage/debian/control"
  rmdir "$stage/debian"
fi
mkdir -p "$app/node_modules"
node scripts/stage-runtime.mjs "$app"
rm -rf "$app/scripts/__pycache__"
# Keep existing libvirt inventory as the default. The separate direct-QEMU
# launcher uses its own persistent profiles; there is no implicit migration.
cp "$(command -v node)" "$app/node"
cp "$(dirname "$(command -v node)")/../LICENSE" "$app/Node-LICENSE"
cp -R ../../docs/user "$app/help"
"$app/node" tests/packaged-shell.mjs "$app"
cat > "$stage/DEBIAN/control" <<CONTROL
Package: virtufold
Version: $deb_version
Architecture: amd64
Maintainer: CodeDriveRepeat <noreply@github.com>
Pre-Depends: python3
Depends: ${runtime_dependencies:+$runtime_dependencies, }libc6 (>= 2.35), libstdc++6, libatomic1, python3, python3-libvirt, iproute2, qemu-system-x86, qemu-utils, libvirt-daemon-system, libvirt-clients, libvirt-daemon-driver-qemu, libvirt-daemon-config-network, virt-viewer, xdg-utils, dnsmasq-base, zenity, ovmf, swtpm, swtpm-tools
Suggests: openssh-server, freerdp3-x11 | freerdp2-x11
Description: VirtuFold local virtualization manager
 Browser interface for Linux KVM, virtual networks and virtual disks.
CONTROL
# Embed the guard: preinst must not execute the old installation or any
# user-owned update hooks. Python is an explicit pre-dependency for this reason.
for script in preinst prerm postinst postrm; do
  case "$script" in
    preinst) actions='install|upgrade'; operation=acquire ;;
    prerm) actions='remove|upgrade|deconfigure'; operation=acquire ;;
    postinst) actions='configure|abort-upgrade|abort-remove|abort-deconfigure'; operation=release ;;
    postrm) actions='remove|purge|abort-install|abort-upgrade|failed-upgrade'; operation=release ;;
  esac
  {
    printf '#!/bin/sh\nset -eu\ncase "${1:-}" in\n  %s) ;;\n  *) exit 0 ;;\nesac\n' "$actions"
    if [[ "$operation" == release ]]; then
      printf 'if [ ! -e /run/virtufold-package-maintenance ] && [ ! -L /run/virtufold-package-maintenance ]; then exit 0; fi\n'
    fi
    printf '/usr/bin/python3 -I -S - %s <<\x27VIRTUFOLD_PACKAGE_GUARD\x27\n' "$operation"
    cat packaging/linux-maintenance.py
    printf '\nVIRTUFOLD_PACKAGE_GUARD\n'
  } > "$stage/DEBIAN/$script"
  chmod 755 "$stage/DEBIAN/$script"
done
cat > "$stage/usr/bin/virtufold" <<'LAUNCH'
#!/bin/sh
exec /opt/virtufold/node /opt/virtufold/scripts/installed-launcher.mjs "$@"
LAUNCH
chmod 755 "$stage/usr/bin/virtufold"
cat > "$stage/usr/share/applications/virtufold.desktop" <<'ENTRY'
[Desktop Entry]
Type=Application
Name=VirtuFold
Icon=/opt/virtufold/dist/virtufold.svg
Exec=/usr/bin/virtufold
Terminal=false
Categories=System;
ENTRY
cat > "$stage/usr/share/applications/virtufold-qemu.desktop" <<'ENTRY'
[Desktop Entry]
Type=Application
Name=VirtuFold (QEMU)
Icon=/opt/virtufold/dist/virtufold.svg
Exec=/usr/bin/virtufold --backend=direct
Terminal=false
Categories=System;
Comment=Hardware, NIC, VNet and browser console workflows using direct QEMU
ENTRY
node scripts/update-manifest.mjs "$app" "$version"
find "$stage" -exec touch -h -d "@$SOURCE_DATE_EPOCH" {} +
node scripts/export-update.mjs "$app" "$output/VirtuFold-$version-linux-x64-update.tar.gz"
dpkg-deb --root-owner-group -Zgzip -z6 --build "$stage" "$output/virtufold_${deb_version}_amd64.deb"
