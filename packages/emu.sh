#!/bin/bash
# emu.sh IMGDIR STATEDIR [NAME]: start our own copy of the emulated iDRAC6 (see docs/qemu.md) with the
# images of IMGDIR and the state of STATEDIR. No port published, no network at all for the container.
# emu.sh stop [NAME]
cd "$(dirname "$0")/.." || exit 1
if [ "$1" = stop ]; then docker rm -f "${2:-idrac6-pkg}"; exit; fi
IMG=$(realpath "$1") && mkdir -p "$2" && ST=$(realpath "$2") && N=${3:-idrac6-pkg} || exit 1
docker rm -f "$N" >/dev/null 2>&1
docker run -d --name "$N" --init --network none -e APPEND -e QEXTRA -e GUESTFWD -v "$PWD/work/qbuild:/build:ro" \
  -v "$PWD/qemu:/q:ro" -v "$IMG:/img:ro" -v "$ST:/state" idrac6-qemu /q/up.sh
