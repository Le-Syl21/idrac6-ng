#!/bin/bash
# zlib.sh: libz.so.1, drop-in for Dell's 1.2.3.
set -e
V=1.4; mkdir -p /tmp/b; tar xzf /p/work/pkg/dl/zlib-$V.tar.gz -C /tmp/b --strip-components=1; cd /tmp/b
CHOST=dell CC=dell-gcc AR=dell-ar RANLIB=dell-ranlib LDSHARED="dell-gcc -shared -Wl,-soname,libz.so.1 -Wl,--version-script,zlib.map" CFLAGS="-O3 -fPIC" ./configure --prefix=/out/zlib --shared > /tmp/log 2>&1 || { tail /tmp/log; exit 1; }
make -j$JOBS libz.a libz.so.$V > /tmp/log 2>&1 || { tail -20 /tmp/log; exit 1; }
make install-libs > /tmp/log 2>&1 || true
mkdir -p /out/zlib/include /out/zlib/lib; cp zlib.h zconf.h /out/zlib/include/; cp libz.a /out/zlib/lib/; dell-strip -o /out/zlib/libz.so.1 libz.so.$V
ls -l /out/zlib
