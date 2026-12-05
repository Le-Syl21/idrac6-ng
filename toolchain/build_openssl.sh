#!/bin/bash
# build_openssl.sh TARBALL PREFIX: static OpenSSL for the OABI target (run in the idrac6-tc image,
# after wrap.sh). Only what a TLS 1.2/1.3 front needs.
set -e
export PATH=/opt/oabi/bin:$PATH
rm -rf /tmp/ossl; mkdir -p /tmp/ossl; tar xzf "$1" -C /tmp/ossl --strip-components=1; cd /tmp/ossl
./Configure linux-generic32 no-shared no-asm no-dso no-module no-async no-threads no-tests no-docs no-apps \
  no-engine no-comp no-legacy no-ssl3 no-tls1 no-tls1_1 no-dtls no-quic no-srp no-psk no-cms no-cmp no-ts no-ct \
  no-ocsp no-idea no-seed no-camellia no-aria no-bf no-cast no-rc2 no-rc4 no-des no-md4 no-sm2 no-sm3 no-sm4 \
  no-ml-kem no-ml-dsa no-slh-dsa no-afalgeng no-ktls no-secure-memory no-atexit no-gost no-whirlpool no-rmd160 \
  --prefix="$2" --libdir=lib --cross-compile-prefix=oabi- -march=armv5te -Os -D_GNU_SOURCE
make -k -j"${JOBS:-12}" build_libs 2>&1 | tee /tmp/ossl.log | grep -E 'error|Error|\*\*\*' | head -60
ls -l libssl.a libcrypto.a && make install_dev >/dev/null 2>&1 && ls -l "$2"/lib
