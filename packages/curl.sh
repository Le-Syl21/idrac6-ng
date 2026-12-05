#!/bin/bash
# curl.sh: libcurl.so.4, HTTP only as Dell's 7.17.0 (its libcurl links no TLS library).
set -e
V=8.23.0; mkdir -p /tmp/b; tar xJf /p/work/pkg/dl/curl-$V.tar.xz -C /tmp/b --strip-components=1; cd /tmp/b
patch -s -p1 < /p/packages/patches/curl-$V-idrac6.patch
export CC=dell-gcc AR=dell-ar RANLIB=dell-ranlib STRIP=dell-strip
./configure --host=arm-unknown-linux-gnu --build=x86_64-linux-gnu --prefix=/usr --disable-static --enable-shared --without-ssl \
  --without-libpsl --without-zlib --without-brotli --without-zstd --without-nghttp2 --without-libidn2 --without-librtmp \
  --without-libssh2 --disable-threaded-resolver --disable-ldap --disable-ldaps --disable-rtsp --disable-dict --disable-gopher \
  --disable-imap --disable-pop3 --disable-smtp --disable-mqtt --disable-smb --disable-docs --disable-ntlm --disable-unix-sockets \
  --disable-websockets --disable-alt-svc --disable-hsts --disable-doh --disable-pthreads LDFLAGS=-Wl,--as-needed CFLAGS="-O2 -std=gnu99" ${CONF:-} > /tmp/log 2>&1 || { tail -20 /tmp/log; exit 1; }
make -C lib -j$JOBS libcurl.la > /tmp/log 2>&1 || { grep -E 'error|undefined|cannot' /tmp/log | head -30; tail -5 /tmp/log; exit 1; }
mkdir -p /out/curl; dell-strip -o /out/curl/libcurl.so.4 $(readlink -f lib/.libs/libcurl.so.4); ls -l /out/curl
