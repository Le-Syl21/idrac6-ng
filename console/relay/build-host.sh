#!/bin/sh
# Builds the relay for this PC (x86_64, static OpenSSL of Debian 13 not needed: dynamic, run it in the same image).
# Usage: build-host.sh [OUT]   OUT (default ~/.cache/claude-work/i6relay): the binary idrac6-relay
set -eu
here=$(cd "$(dirname "$0")" && pwd)
out=${1:-$HOME/.cache/claude-work/i6relay}
mkdir -p "$out"
docker image inspect idrac6-relay-host >/dev/null 2>&1 || docker build -q -t idrac6-relay-host - >/dev/null <<'D'
FROM debian:13
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends gcc libc6-dev libssl-dev openssl python3 ca-certificates >/dev/null && rm -rf /var/lib/apt/lists/*
D
docker run --rm -u "$(id -u):$(id -g)" -v "$here:/s:ro" -v "$out:/o" idrac6-relay-host \
  gcc -std=gnu99 -O2 -Wall -Wextra -Werror -Wno-sign-compare -o /o/idrac6-relay /s/relay.c -lssl -lcrypto
ls -l "$out/idrac6-relay"
