#!/bin/bash
# ossl35.sh: static OpenSSL 3.5 LTS for our own programs linked against Dell's libc (soft float).
set -e
V=3.5.10; mkdir -p /tmp/b; tar xzf /p/work/pkg/dl/openssl-$V.tar.gz -C /tmp/b --strip-components=1; cd /tmp/b
./Configure linux-generic32 no-shared no-asm no-dso no-module no-async no-threads no-tests no-docs no-apps \
  no-engine no-comp no-legacy no-ssl3 no-tls1 no-tls1_1 no-dtls no-quic no-srp no-psk no-cms no-cmp no-ts no-ct \
  no-ocsp no-idea no-seed no-camellia no-aria no-bf no-cast no-rc2 no-rc4 no-des no-md4 no-sm2 no-sm3 no-sm4 \
  no-ml-kem no-ml-dsa no-slh-dsa no-afalgeng no-ktls no-secure-memory no-atexit no-gost no-whirlpool no-rmd160 \
  --prefix=/out/ossl35 --libdir=lib --cross-compile-prefix=dell- -O2 >/dev/null
make -j$JOBS build_libs > /tmp/log 2>&1 || { grep -E 'error|undefined' /tmp/log | head -30; exit 1; }
make install_dev > /dev/null 2>&1; ls -l /out/ossl35/lib
