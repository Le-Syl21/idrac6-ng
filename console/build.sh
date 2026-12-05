#!/bin/sh
# Builds web/codec.wasm and the replayer in a container, outside the repository.
# Usage: build.sh [OUT]   OUT (default ~/.cache/claude-work/i6c-target) is the build directory
set -eu
here=$(cd "$(dirname "$0")" && pwd)
out=${1:-$HOME/.cache/claude-work/i6c-target}
mkdir -p "$out"
docker run --rm -v "$here:/c" -v "$out:/target" -e CARGO_TARGET_DIR=/target -e OWNER="$(id -u):$(id -g)" -w /c rust:latest sh -euc '
  rustup -q target add wasm32-unknown-unknown x86_64-unknown-linux-musl
  cargo build -q --locked -p idrac6-video --lib --profile wasm --target wasm32-unknown-unknown
  cargo build -q --locked -p relay-dev --release --target x86_64-unknown-linux-musl
  cp /target/wasm32-unknown-unknown/wasm/idrac6_video.wasm web/codec.wasm
  cp /target/x86_64-unknown-linux-musl/release/relay-dev /target/relay-dev
  chmod 644 web/codec.wasm
  chown "$OWNER" web/codec.wasm
  chown -R "$OWNER" /target'
ls -l "$here/web/codec.wasm" "$out/relay-dev"
