#!/bin/sh
set -eu
fixture_dir=/tmp/virtufold-iso-fixture
mkdir -p "$fixture_dir"
curl -fL https://dl-cdn.alpinelinux.org/alpine/v3.23/releases/x86_64/alpine-virt-3.23.8-x86_64.iso -o "$fixture_dir/alpine.iso"
printf '%s  %s\n' 5e0879304cfbc433bcafd007f5ef88f6c717020bf739a7636b5d5598fd1b4671 "$fixture_dir/alpine.iso" | sha256sum -c -
xorriso -osirrox on -indev "$fixture_dir/alpine.iso" -extract /boot/syslinux/syslinux.cfg "$fixture_dir/syslinux.cfg"
sed -i 's/ quiet / console=ttyS0,115200 /' "$fixture_dir/syslinux.cfg"
xorriso -indev "$fixture_dir/alpine.iso" -outdev "$fixture_dir/serial.iso" -boot_image any replay -map "$fixture_dir/syslinux.cfg" /boot/syslinux/syslinux.cfg
