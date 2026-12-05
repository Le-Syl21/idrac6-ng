#!/bin/sh
# compat.sh NODE_MODULES EMULATOR [BROWSERS]: the rows of docs/compatibility.md that a browser can check on the emulator,
# for chromium and firefox (default both). Starts packages/fwd.py in the emulator's container (the relay's 5901 -> 8901).
# Env: USER_/PASS, AD_USER/AD_PW, UP (adca.pem, kt.keytab), SHOTS. Single sign-on is webui/test/sso.sh.
set -e
here=$(cd "$(dirname "$0")/../.." && pwd); mods=$1; emu=$2
docker cp -q "$here/packages/fwd.py" "$emu:/tmp/fwd.py"
docker exec "$emu" sh -c 'for p in /proc/[0-9]*; do [ "${p#/proc/}" != $$ ] && grep -q fwd.py $p/cmdline 2>/dev/null && kill ${p#/proc/}; done; exit 0'
docker exec -d "$emu" python3 /tmp/fwd.py 5901:8901
for br in ${3:-chromium firefox}; do
  docker run --rm --ipc=host --network container:$emu -e BROWSER=$br -e USER_ -e PASS -e AD_USER -e AD_PW ${UP:+-v "$UP":/up:ro -e UP=/up} \
    -v "$mods":/node_modules:ro -v "$here":/w:ro mcr.microsoft.com/playwright:v1.49.0 sh -c 'cd /tmp && cp /w/webui/test/compat.mjs . && node compat.mjs' || true
done
