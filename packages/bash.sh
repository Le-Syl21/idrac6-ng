#!/bin/bash
# bash.sh: bash 5.3 with upstream's patches; Dell's is 3.2.0, without the 2014 "Shellshock" fixes.
set -e
V=5.3; mkdir -p /tmp/b; tar xzf /p/work/pkg/dl/bash-$V.tar.gz -C /tmp/b --strip-components=1; cd /tmp/b
for p in /p/work/pkg/dl/bash53-???; do patch -s -p0 < $p; done
export CC=dell-gcc AR=dell-ar RANLIB=dell-ranlib STRIP=dell-strip CC_FOR_BUILD=gcc
./configure --host=arm-unknown-linux-gnu --build=x86_64-linux-gnu --prefix= --without-bash-malloc --disable-nls --enable-largefile \
  --without-curses --disable-progcomp --disable-net-redirections CFLAGS="-Os -std=gnu99" ${CONF:-} > /tmp/log 2>&1 || { tail -20 /tmp/log; exit 1; }
make -j$JOBS bash > /tmp/log 2>&1 || { grep -E 'error|undefined|cannot' /tmp/log | head -30; tail -5 /tmp/log; exit 1; }
mkdir -p /out/bash; dell-strip -o /out/bash/bash bash; ls -l /out/bash
