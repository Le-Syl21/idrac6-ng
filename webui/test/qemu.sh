#!/bin/sh
# qemu.sh NODE_MODULES EMULATOR [STEPS]: the writes of the pages against an emulated iDRAC (packages/emu.sh), through
# serve.py --proxy --writes in the emulator's network. Each step sets a value from a page, reads it back, puts it back.
# STEPS: names of webui/test/qemu.mjs, comma-separated (default: all but reset, that restarts the iDRAC, and adlogin, that
# needs a directory: AD_* variables, docs/active-directory.md; nor rights, that needs RIGHTS_USERS).
set -e
here=$(cd "$(dirname "$0")/../.." && pwd); mods=$1; emu=$2; steps=${3:-}
name=$emu-serve
docker rm -f $name >/dev/null 2>&1 || true
docker run -d --rm --network container:$emu --name $name -v "$here":/w:ro "${PY:-python:3.14-slim}" python3 -I /w/webui/tools/serve.py --proxy 8443 --writes >/dev/null
trap 'docker rm -f $name $name-pw >/dev/null 2>&1' EXIT
for i in 1 2 3 4 5 6 7 8 9 10; do docker exec $name python3 -c "import socket; socket.create_connection((\"127.0.0.1\", 8610))" 2>/dev/null && break; sleep 1; done
docker rm -f $name-pw >/dev/null 2>&1 || true
docker run --rm --name $name-pw --ipc=host --network container:$emu -e STEPS="$steps" -e USER_="${USER_:-root}" -e PASS="${PASS:-calvin}" -e AD_DOMAIN -e AD_DC -e AD_ADMIN -e AD_READER -e AD_CA -e AD_GROUPS -e RIGHTS_USERS -v "$mods":/node_modules:ro -v "$here":/w:ro ${SHOTS:+-v "$SHOTS":/shots -e SHOTS=/shots} ${UP:+-v "$UP":/up:ro -e UP=/up} mcr.microsoft.com/playwright:v1.49.0 \
  sh -c 'mkdir /t && cp -r /w/webui/site /t/ && echo "{\"type\":\"module\"}" >/t/package.json && export SITE=/t/site; timeout 3000 node /w/webui/test/qemu.mjs'
