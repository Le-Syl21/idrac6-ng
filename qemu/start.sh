#!/bin/bash
# start.sh: start the emulated iDRAC6 in the container idrac6-emu (no port published).
cd "$(dirname "$0")/.."; mkdir -p work/state; docker rm -f idrac6-emu >/dev/null 2>&1
docker run -d --name idrac6-emu --init -e APPEND -e QEXTRA -v "$PWD/work/qbuild:/build:ro" -v "$PWD/qemu:/q:ro" \
  -v "$PWD/work/292/img:/img:ro" -v "$PWD/work/state:/state" idrac6-qemu /q/up.sh
