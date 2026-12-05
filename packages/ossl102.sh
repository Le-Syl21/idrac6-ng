#!/bin/bash
# ossl102.sh: libssl.so.1.0.0, libcrypto.so.1.0.0 and the openssl command, 1.0.2u plus the security
# patches of Debian LTS / Freexian ELTS (stretch, 1.0.2u-1~deb9u11), same options as Dell's 1.0.2h.
# Debian's packaging patches (version script, cipher policy, c_rehash) are left out: Dell's
# libraries have no symbol versions.
set -e
mkdir -p /tmp/b /tmp/d; tar xzf /p/work/pkg/dl/openssl-1.0.2u.tar.gz -C /tmp/b --strip-components=1
tar xJf "/p/work/pkg/dl/openssl1.0_1.0.2u-1~deb9u11.debian.tar.xz" -C /tmp/d; cd /tmp/b
sed -n '/^CVE-2020-1968/,$p' /tmp/d/debian/patches/series | grep -vE '^#|^$|c_rehash|CVE-2022-1292|CVE-2022-2068|certs-renewal' |
while read -r p; do patch -s -p1 < /tmp/d/debian/patches/$p || { echo "FAILED $p"; exit 1; }; echo "patch $p"; done
export CROSS_COMPILE=dell-
./Configure linux-generic32 shared zlib-dynamic threads enable-md2 --openssldir=/etc/ssl --prefix=/usr \
  -I/out/zlib/include -O3 -fomit-frame-pointer ${CONF:-} > /tmp/conf.log
make depend > /dev/null 2>&1 || true
make -j$JOBS build_crypto > /tmp/log 2>&1 || { grep -E 'error|undefined' /tmp/log | head; tail -5 /tmp/log; exit 1; }
make build_ssl build_engines >> /tmp/log 2>&1 || true
make -j1 build_libs build_apps > /tmp/log2 2>&1 || { grep -E 'error|undefined|rror:' /tmp/log2 | head -20; tail -5 /tmp/log2; exit 1; }
mkdir -p /out/ossl102/include
for f in libcrypto.so.1.0.0 libssl.so.1.0.0; do dell-strip -o /out/ossl102/$f $f; done
dell-strip -o /out/ossl102/openssl apps/openssl; cp -rL include/openssl /out/ossl102/include/
ls -l /out/ossl102
