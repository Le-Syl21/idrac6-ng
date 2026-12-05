#!/usr/bin/env bash
# Fetch the projects we study into vendor/ (not committed). Re-run to update.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p vendor
get() { # url dir [git clone options]
  local url=$1 dir=vendor/$2; shift 2
  if [ -d "$dir/.git" ]; then git -C "$dir" pull -q --ff-only || echo "not updated: $dir"
  else git clone -q "$@" "$url" "$dir"; fi
  echo "$dir $(git -C "$dir" log -1 --format='%h %cs')"
}
G=https://github.com
get $G/OpeniDrac/firmimg                firmimg
get $G/OpeniDrac/idrac-rootfs           idrac-rootfs
get $G/OpeniDrac/wpcm450-openocd        wpcm450-openocd
get $G/neuschaefer/wpcm450              wpcm450
get $G/neuschaefer/wpcm450.wiki.git     wpcm450-wiki
get $G/mdrobniu/idrac6-modern           idrac6-modern
get $G/skylord123/idrac6-rs             idrac6-rs
get $G/mhamzahkhan/ipmi-connect         ipmi-connect
get $G/peterupton/supermicro-X9DRi-F-BMC-update supermicro-x9dri-f
# QEMU with a WPCM450 machine (2021), only with --qemu
if [ "${1:-}" = --qemu ]; then
  get $G/StidOfficial/qemu qemu-wpcm450 --depth 1 --single-branch -b wpcm450-npcm7xx-base
fi
# Dell's GPL sources, only with --dell (larger)
if [ "${1:-}" = --dell ]; then
  get $G/neuschaefer/linux  dell-linux-2.92 --depth 1 --single-branch -b vendor/dell-idrac6-2.92
  get $G/neuschaefer/u-boot dell-uboot-1.70 --depth 1 --single-branch -b vendor/dell-idrac6-1.70
fi
