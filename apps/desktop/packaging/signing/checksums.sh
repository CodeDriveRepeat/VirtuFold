#!/bin/bash
set -euo pipefail
for name in RELEASE_GPG_PRIVATE_KEY_ASC RELEASE_GPG_PASSPHRASE RELEASE_GPG_FINGERPRINT; do
  [[ -n ${!name:-} ]] || { echo "Missing signing setting: $name" >&2; exit 1; }
done
[[ $RELEASE_GPG_FINGERPRINT =~ ^([A-F0-9]{40}|[A-F0-9]{64})$ ]] || { echo 'Full uppercase publisher key fingerprint required.' >&2; exit 1; }
cd "$1"
sha256sum --check SHA256SUMS.txt
umask 077
export GNUPGHOME
GNUPGHOME=$(mktemp -d "${RUNNER_TEMP:-/tmp}/virtufold-gpg.XXXXXX")
cleanup() { gpgconf --kill gpg-agent >/dev/null 2>&1 || true; rm -rf -- "$GNUPGHOME"; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
printf '%s' "$RELEASE_GPG_PRIVATE_KEY_ASC" | gpg --batch --import 2>/dev/null
fingerprint=$(gpg --batch --with-colons --list-secret-keys "$RELEASE_GPG_FINGERPRINT" | awk -F: '$1=="fpr" {print $10; exit}')
[[ $fingerprint == "$RELEASE_GPG_FINGERPRINT" ]] || { echo 'Wrong publisher key.' >&2; exit 1; }
printf '%s' "$RELEASE_GPG_PASSPHRASE" | gpg --batch --yes --pinentry-mode loopback --passphrase-fd 0 --local-user "$RELEASE_GPG_FINGERPRINT" --armor --detach-sign SHA256SUMS.txt
gpg --batch --verify SHA256SUMS.txt.asc SHA256SUMS.txt
gpg --batch --armor --export "$RELEASE_GPG_FINGERPRINT" > publisher-signing-key.asc
printf '%s\n' "$RELEASE_GPG_FINGERPRINT" > publisher-key-fingerprint.txt
