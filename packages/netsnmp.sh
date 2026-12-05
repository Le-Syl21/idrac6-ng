#!/bin/bash
# netsnmp.sh: libnetsnmp, libnetsnmpagent, libnetsnmphelpers 5.4.4 (last 5.4) for Dell's 5.4.1; Dell's own
# MIB modules (libnetsnmpmibs) and snmpd stay. Needs out/ossl102.
set -e
V=5.4.4; mkdir -p /tmp/b; tar xzf /p/work/pkg/dl/net-snmp-$V.tar.gz -C /tmp/b --strip-components=1; cd /tmp/b
mkdir -p /tmp/o/lib; ln -s /out/ossl102/include /tmp/o/include; ln -s /out/ossl102/libcrypto.so.1.0.0 /tmp/o/lib/libcrypto.so
export NODEFS=-Wl,--no-undefined-version
export CC=dell-gcc AR=dell-ar RANLIB=dell-ranlib STRIP=dell-strip
./configure --host=arm-unknown-linux-gnu --build=x86_64-linux-gnu --prefix=/usr --enable-static=no --enable-shared \
  --enable-mini-agent --disable-mib-loading --disable-privacy --disable-embedded-perl --without-perl-modules \
  --disable-manuals --with-endianness=little --with-default-snmp-version=1 --with-sys-contact=support@dell.com \
  --with-sys-location=unknown --with-logfile=/var/log/snmpd.log --with-persistent-directory=/var/net-snmp \
  --with-transports=UDPIPv6 --enable-ipv6 --without-rpm --without-kmem-usage --with-openssl=/tmp/o --disable-scripts \
  --with-ldflags='-L/tmp/o/lib -Wl,--allow-shlib-undefined -Wl,-z,nodefs' --with-cflags='-O2 -I/tmp/o/include' < /dev/null > /tmp/log 2>&1 || { tail -20 /tmp/log; exit 1; }
make -C snmplib -j$JOBS > /tmp/log 2>&1 || { grep -E 'error|undefined|cannot' /tmp/log | head -20; tail -5 /tmp/log; exit 1; }
make -C agent libnetsnmpagent.la > /tmp/log 2>&1 || { grep -E 'error|undefined|cannot' /tmp/log | head -20; tail -5 /tmp/log; exit 1; }
make -C agent/helpers libnetsnmphelpers.la > /tmp/log 2>&1 || { grep -E 'error|undefined|cannot' /tmp/log | head -20; tail -5 /tmp/log; exit 1; }
mkdir -p /out/netsnmp
for f in $(find . -path '*/.libs/libnetsnmp*.so.15'); do dell-strip -o /out/netsnmp/$(basename $f) $(readlink -f $f); done
ls -l /out/netsnmp
