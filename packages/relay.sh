#!/bin/bash
# relay.sh: the console relay (console/relay/relay.c) for the iDRAC: Dell's libc, OpenSSL 3.5 static (ossl35.sh first).
set -e
mkdir -p /out/relay
dell-gcc -std=gnu99 -Os -Wall -Wextra -Wno-sign-compare -Wno-missing-field-initializers -I/out/ossl35/include \
  -o /out/relay/idrac6-relay /p/console/relay/relay.c /out/ossl35/lib/libssl.a /out/ossl35/lib/libcrypto.a
dell-strip /out/relay/idrac6-relay
ls -l /out/relay/idrac6-relay
dell-objdump -p /out/relay/idrac6-relay | grep NEEDED
dell-objdump -T /out/relay/idrac6-relay | grep -o 'GLIBC_[0-9.]*' | sort -uV | tail -n 3
