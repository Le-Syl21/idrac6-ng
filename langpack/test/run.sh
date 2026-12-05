#!/bin/sh
# run.sh NODE_MODULES [SHOTS]: browser test of webui/ with the packs in work/langpack. Containers without network.
set -e
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/../.." && pwd); mods=$1; shots=${2:-}
name=idrac6-langpack-test-$$
docker rm -f $name >/dev/null 2>&1 || true
docker run -d --rm --network none --name $name -v "$root":/w:ro "${PY:-python:3.14-slim}" python3 -I /w/webui/tools/serve.py >/dev/null
trap 'docker rm -f $name >/dev/null' EXIT
for i in 1 2 3 4 5 6 7 8 9 10; do docker exec $name python3 -c "import socket; socket.create_connection((\"127.0.0.1\", 8610))" 2>/dev/null && break; sleep 1; done
docker run --rm --ipc=host --network container:$name -v "$mods":/node_modules:ro -v "$here":/t:ro ${shots:+-v "$shots":/shots -e SHOTS=/shots} mcr.microsoft.com/playwright:v1.49.0 timeout 900 node /t/ui.mjs
