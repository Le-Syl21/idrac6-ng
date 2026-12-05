#!/bin/bash
# fetch.sh: download the sources of sources.txt into work/pkg/dl, check their SHA-256 and, where
# upstream's key is in keys/, their signature. Stops at the first mismatch.
set -e
cd "$(dirname "$0")"; D=../work/pkg/dl; mkdir -p $D
export GNUPGHOME=$D/gnupg; mkdir -p -m 700 $GNUPGHOME
gpg -q --batch --import keys/*.asc 2>/dev/null || true
grep -v '^#' sources.txt | while read -r sum f url sig key; do
  [ -e "$D/$f" ] || curl -sfL -m 600 -o "$D/$f" "$url"
  echo "$sum  $D/$f" | sha256sum -c --quiet
  if [ "$sig" != - ]; then
    [ -e "$D/$f$sig" ] || curl -sfL -m 60 -o "$D/$f$sig" "$url$sig"
    gpg -q --batch --verify "$D/$f$sig" "$D/$f" 2>/dev/null || { echo "BAD SIGNATURE: $f"; exit 1; }
    echo "ok, signed ($key): $f"
  else
    echo "ok, pinned checksum only: $f"
  fi
done
