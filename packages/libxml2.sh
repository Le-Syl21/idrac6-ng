#!/bin/bash
# libxml2.sh: libxml2.so.2, Debian bookworm's 2.9.14 and its security patches, drop-in for 2.9.0.
set -e
mkdir -p /tmp/b /tmp/d; tar xJf "/p/work/pkg/dl/libxml2_2.9.14+dfsg.orig.tar.xz" -C /tmp/b --strip-components=1
tar xJf "/p/work/pkg/dl/libxml2_2.9.14+dfsg-1.3~deb12u6.debian.tar.xz" -C /tmp/d; cd /tmp/b
grep -vE '^#|^$' /tmp/d/debian/patches/series | while read -r p _; do patch -s -p1 < /tmp/d/debian/patches/$p && echo "patch $p" || { echo "FAILED $p"; exit 1; }; done
export CC=dell-gcc AR=dell-ar RANLIB=dell-ranlib STRIP=dell-strip
touch aclocal.m4 configure config.h.in Makefile.in */Makefile.in 2>/dev/null || true
./configure --host=arm-unknown-linux-gnu --build=x86_64-linux-gnu --prefix=/usr --disable-static --without-python --without-lzma \
  --without-icu --without-iconv --with-zlib=/out/zlib --with-threads --with-legacy ${CONF:-} CFLAGS="-O2 -std=gnu99" \
  Z_CFLAGS=-I/out/zlib/include Z_LIBS="/out/zlib/libz.so.1" > /tmp/log 2>&1 || { tail -20 /tmp/log; exit 1; }
make -j$JOBS libxml2.la > /tmp/log 2>&1 || { grep -E 'error|undefined|cannot' /tmp/log | head -20; tail -5 /tmp/log; exit 1; }
mkdir -p /out/libxml2/include; dell-strip -o /out/libxml2/libxml2.so.2 $(readlink -f .libs/libxml2.so.2); cp -r include/libxml /out/libxml2/include/
grep -E '^#define LIBXML_.*ENABLED' -B1 include/libxml/xmlversion.h | grep '#if' ; ls -l /out/libxml2
