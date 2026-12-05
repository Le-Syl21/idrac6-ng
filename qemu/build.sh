#!/bin/bash
# build.sh: (in the idrac6-qemu image) build vendor/qemu-wpcm450 (/src) into /build.
set -e
git config --global --add safe.directory "*"; mkdir -p /build/src; cp -a -u /src/. /build/src/; cd /build/src; mkdir -p build; cd build
[ -e build.ninja ] || ../configure --target-list=arm-softmmu --disable-werror --disable-docs --disable-tools --disable-guest-agent --disable-user --disable-vnc --disable-gtk --disable-sdl --disable-capstone --with-git-submodules=ignore --meson=internal --enable-slirp=system --enable-fdt=system > /build/conf.log 2>&1
ninja -j14 qemu-system-arm 2>&1 | grep -E 'error:|FAILED|warning: unused|^ninja: err' | head -30 || true
cp qemu-system-arm /build/new && mv -f /build/new /build/qemu-system-arm-wpcm450
