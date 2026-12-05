#!/bin/bash
# client.sh: the same OpenSSH as an x86-64 static client for the tests (no OpenSSL: ed25519, curve25519,
# mlkem, chacha20 and AES-CTR only).
set -e
mkdir -p /tmp/b; tar xzf /p/work/pkg/dl/openssh-10.6p2.tar.gz -C /tmp/b --strip-components=1; cd /tmp/b
./configure --without-openssl --without-zlib --without-pam --disable-security-key --disable-pkcs11 --with-ldflags=-static --without-hardening > /tmp/log 2>&1 || { tail /tmp/log; exit 1; }
make -j$JOBS ssh ssh-keygen ssh-keyscan > /tmp/log 2>&1 || { tail /tmp/log; exit 1; }
mkdir -p /out/client; cp ssh ssh-keygen ssh-keyscan /out/client; ./ssh -V
