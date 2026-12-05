#!/bin/bash
# libpng.sh: libpng12.so.0, 1.2.59 (last 1.2), drop-in for 1.2.20.
set -e
V=1.2.59; mkdir -p /tmp/b; tar xJf /p/work/pkg/dl/libpng-$V.tar.xz -C /tmp/b --strip-components=1; cd /tmp/b
export CC=dell-gcc AR=dell-ar RANLIB=dell-ranlib STRIP=dell-strip
ln -sf /out/zlib/libz.so.1 /opt/dell/lib/libz.so; cp /out/zlib/include/*.h .
./configure --host=arm-unknown-linux-gnu --build=x86_64-linux-gnu --prefix=/usr --disable-static CFLAGS="-O2 -I." > /tmp/log 2>&1 || { tail -20 /tmp/log; exit 1; }
make -j$JOBS libpng12.la > /tmp/log 2>&1 || { grep -E 'error|undefined|cannot' /tmp/log | head -20; tail -5 /tmp/log; exit 1; }
mkdir -p /out/libpng; dell-strip -o /out/libpng/libpng12.so.0 $(readlink -f .libs/libpng12.so.0); ls -l /out/libpng
