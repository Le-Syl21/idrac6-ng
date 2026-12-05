#!/bin/sh
# Browser test. Usage: run.sh NODE_MODULES OUT [chromium|firefox|webkit]
# after build.sh; NODE_MODULES must hold playwright.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
bin=${I6C_BIN:-$HOME/.cache/claude-work/i6c-target}
mkdir -p "$2"
docker run --rm --ipc=host --user "$(id -u):$(id -g)" -e HOME=/tmp -e NODE_MODULES=/nm/node_modules -e RELAY=/bin-dev/relay-dev -e WEB=/c/web -e DATA=/tmp/data -e OUT=/out \
  -e BROWSER="${3:-chromium}" -v "$1:/nm/node_modules:ro" -v "$here:/c:ro" -v "$bin:/bin-dev:ro" -v "$2:/out" \
  mcr.microsoft.com/playwright:v1.49.0 sh -c '/bin-dev/relay-dev gen /tmp/data && node /c/test/page.mjs'
