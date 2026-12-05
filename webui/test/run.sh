#!/bin/sh
# run.sh NODE_MODULES [SHOTS]: index and browser tests on fixtures (PACKS=no: without language packs), everything inside containers without network.
set -e
here=$(cd "$(dirname "$0")/../.." && pwd); mods=$1; shots=${2:-}
name=${NAME:-idrac6-webui-test-$$}
docker rm -f $name >/dev/null 2>&1 || true
docker run -d --rm --network none --name $name -v "$here":/w:ro "${PY:-python:3.14-slim}" python3 -I /w/webui/tools/serve.py ${PACKS:+--langpack /none} >/dev/null
for i in 1 2 3 4 5 6 7 8 9 10; do docker exec $name python3 -c "import socket; socket.create_connection((\"127.0.0.1\", 8610))" 2>/dev/null && break; sleep 1; done
trap 'docker rm -f $name >/dev/null' EXIT
docker run --rm --ipc=host --network container:$name -e TESTS="$TESTS" -v "$mods":/node_modules:ro -v "$here":/w:ro ${shots:+-v "$shots":/shots -e SHOTS=/shots} mcr.microsoft.com/playwright:v1.49.0 \
  sh -c 'mkdir /t && cp -r /w/webui/site /t/ && echo "{\"type\":\"module\"}" >/t/package.json && export SITE=/t/site; r=0; for f in ${TESTS:-index search ui sets}; do timeout 900 node /w/webui/test/$f.mjs || r=1; done; exit $r'
