#!/bin/bash
set -euo pipefail
[[ $(uname -s) == Darwin ]] || { echo 'macOS signing requires a Mac.' >&2; exit 1; }
for name in MACOS_CERTIFICATES_P12_BASE64 MACOS_CERTIFICATES_PASSWORD MACOS_APPLICATION_IDENTITY MACOS_INSTALLER_IDENTITY APPLE_TEAM_ID APPLE_NOTARY_KEY_P8_BASE64 APPLE_NOTARY_KEY_ID APPLE_NOTARY_ISSUER_ID; do
  [[ -n ${!name:-} ]] || { echo "Missing signing setting: $name" >&2; exit 1; }
done
[[ $APPLE_TEAM_ID =~ ^[A-Z0-9]{10}$ && $MACOS_APPLICATION_IDENTITY == "Developer ID Application: "*" ($APPLE_TEAM_ID)" && $MACOS_INSTALLER_IDENTITY == "Developer ID Installer: "*" ($APPLE_TEAM_ID)" ]] || { echo 'Expected Developer ID identities for the configured team.' >&2; exit 1; }
repo=$(cd "$(dirname "$0")/../../../.." && pwd)
stage=$(cd "$1" && pwd)
umask 077
work=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/virtufold-signing.XXXXXX")
keychain="$work/publisher.keychain-db"
cleanup() {
  security delete-keychain "$keychain" >/dev/null 2>&1 || true
  rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export VIRTUFOLD_SIGNING_WORK="$work"
python3 - <<'PY'
import base64,os,pathlib
root=pathlib.Path(os.environ['VIRTUFOLD_SIGNING_WORK'])
for variable,name in [('MACOS_CERTIFICATES_P12_BASE64','identities.p12'),('APPLE_NOTARY_KEY_P8_BASE64','notary.p8')]:
    (root/name).write_bytes(base64.b64decode(os.environ[variable],validate=True))
PY
password=$(openssl rand -hex 32)
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 21600 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$work/identities.p12" -k "$keychain" -P "$MACOS_CERTIFICATES_PASSWORD" -T /usr/bin/codesign -T /usr/bin/productsign
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
installer=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["installer"])' "$stage/input.json")
pkgutil --expand-full "$stage/payload/$installer" "$work/expanded"
app=$(python3 - "$work/expanded" <<'PY'
from pathlib import Path
import sys
apps=list(Path(sys.argv[1]).rglob('VirtuFold.app'))
if len(apps)!=1 or not apps[0].is_dir():raise ValueError('Expected exactly one app')
print(apps[0])
PY
)
resources="$app/Contents/Resources"
clang -Wall -Wextra -Werror -O2 "$repo/apps/desktop/packaging/signing/launcher.c" -o "$app/Contents/MacOS/VirtuFold"
cat > "$work/jit.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>com.apple.security.cs.allow-jit</key><true/></dict></plist>
PLIST
cat > "$work/hypervisor.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>com.apple.security.cs.allow-jit</key><true/><key>com.apple.security.hypervisor</key><true/></dict></plist>
PLIST
# Link-time objects/debug symbols in native addon build trees are not loadable code.
while IFS= read -r -d '' binary; do
  description=$(file -b "$binary")
  case "$description" in *Mach-O*' object '*|*Mach-O*'dSYM companion'*) continue ;; esac
  if [[ $description == *Mach-O* ]]; then
    flags=(--force --timestamp --options runtime --keychain "$keychain" --sign "$MACOS_APPLICATION_IDENTITY")
    if [[ $binary == "$resources/node" ]]; then flags+=(--entitlements "$work/jit.plist"); fi
    if [[ $binary == "$resources/qemu/qemu-system-x86_64" ]]; then flags+=(--entitlements "$work/hypervisor.plist"); fi
    codesign "${flags[@]}" "$binary"
    codesign --verify --strict "$binary"
    codesign -dv "$binary" 2>&1 | grep -Fx "TeamIdentifier=$APPLE_TEAM_ID" >/dev/null
  fi
done < <(find "$app" -type f -print0)
# Signatures change runtime digests; regenerate before sealing the app bundle.
python3 - "$resources/qemu" <<'PY'
from pathlib import Path
import hashlib,json,sys
root=Path(sys.argv[1]);file=root/'virtufold-runtime.json';record=json.loads(file.read_text())
for name,entry in record['files'].items():
    path=root/name
    if not path.is_file() or path.is_symlink() or root.resolve() not in path.resolve().parents:raise ValueError('Unsafe runtime manifest path')
    with path.open('rb') as stream:entry['sha256']=hashlib.file_digest(stream,'sha256').hexdigest()
    entry['bytes']=path.stat().st_size
file.write_text(json.dumps(record,indent=2)+'\n')
PY
codesign --force --timestamp --options runtime --keychain "$keychain" --sign "$MACOS_APPLICATION_IDENTITY" "$app"
codesign --verify --deep --strict "$app"
"$resources/node" "$repo/apps/desktop/tests/packaged-shell.mjs" "$resources"
"$resources/node" "$repo/apps/desktop/tests/packaged-qemu.mjs" "$resources/qemu"
mkdir "$work/payload"
mv "$app" "$work/payload/VirtuFold.app"
version=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"].split("-")[0])' "$stage/input.json")
pkgbuild --root "$work/payload" --install-location /Applications --identifier org.codedriverepeat.virtufold --version "$version" "$work/unsigned.pkg"
productsign --keychain "$keychain" --sign "$MACOS_INSTALLER_IDENTITY" --timestamp "$work/unsigned.pkg" "$work/signed.pkg"
notary=(--key "$work/notary.p8" --key-id "$APPLE_NOTARY_KEY_ID" --issuer "$APPLE_NOTARY_ISSUER_ID")
xcrun notarytool submit "$work/signed.pkg" "${notary[@]}" --wait --timeout 30m --output-format json > "$stage/evidence/notary-submission.json"
submission=$(python3 -c 'import json,sys; r=json.load(open(sys.argv[1])); print(r["id"])' "$stage/evidence/notary-submission.json")
xcrun notarytool log "$submission" "${notary[@]}" "$stage/evidence/notary-log.json"
python3 - "$stage/evidence/notary-submission.json" "$stage/evidence/notary-log.json" <<'PY'
import json,sys
for file in sys.argv[1:]:
    if json.load(open(file))['status']!='Accepted':raise ValueError('Apple did not accept this package')
PY
xcrun stapler staple "$work/signed.pkg"
xcrun stapler validate "$work/signed.pkg"
pkgutil --check-signature "$work/signed.pkg" > "$stage/evidence/installer-signature.txt"
grep -F "$MACOS_INSTALLER_IDENTITY" "$stage/evidence/installer-signature.txt" >/dev/null
spctl --assess --type install --verbose=4 "$work/signed.pkg"
spctl --assess --type execute --verbose=4 "$work/payload/VirtuFold.app"
mv "$work/signed.pkg" "$stage/payload/$installer"
# Compare guides extracted from the final stapled artifact, not just staging files.
pkgutil --expand-full "$stage/payload/$installer" "$work/final"
python3 - "$repo" "$stage" "$work/final" <<'PY'
import json,pathlib,sys,hashlib
repo,stage,expanded=map(pathlib.Path,sys.argv[1:]);info=json.loads((stage/'input.json').read_text())
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def files(root):return {p.relative_to(root).as_posix():sha(p) for p in root.rglob('*') if p.is_file()}
guides=list(expanded.rglob('VirtuFold.app/Contents/Resources/user'))
if len(guides)!=1:raise ValueError('Expected one extracted guide directory')
expected=files(repo/'docs/user')
if files(guides[0])!=expected:raise ValueError('Final package guides differ from release source')
digest=sha(stage/'payload'/info['installer'])
(stage/'payload/packaged-documentation.json').write_text(json.dumps(dict(sourceRevision=info['sourceRevision'],installerSha256=digest,files=[dict(path=p,sha256=h) for p,h in sorted(expected.items())]),indent=2)+'\n')
submission=json.loads((stage/'evidence/notary-submission.json').read_text())
import os
(stage/'signing.json').write_text(json.dumps(dict(kind='developer-id-notarized',sourceRevision=info['sourceRevision'],inputSha256=info['inputSha256'],sha256=digest,teamId=os.environ['APPLE_TEAM_ID'],submissionId=submission['id'],status=submission['status']),indent=2)+'\n')
PY
