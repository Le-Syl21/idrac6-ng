#!/bin/bash
# openssh.sh: OpenSSH with Dell's login flow (patches/), dynamic against Dell's libc and libpam, our
# OpenSSL 3.5 inside. Needs out/ossl35.
set -e
V=10.6p2; mkdir -p /tmp/b; tar xzf /p/work/pkg/dl/openssh-$V.tar.gz -C /tmp/b --strip-components=1; cd /tmp/b
patch -s -p1 < /p/packages/patches/openssh-$V-idrac6.patch
# Kernel 2.6.23 on ARM has no ppoll nor pselect6, and glibc 2.3.6 emulates pselect with a race: use
# OpenSSH's own pselect (self-pipe).
# configure cannot run a test program here: select() after RLIMIT_NOFILE 0 works on 2.6.23 (the logins of
# test.sh prove it; poll() would not, and is not used).
sed -i "s/select_works_with_rlimit=no/select_works_with_rlimit=yes/" configure
export ac_cv_func_pselect=no ac_cv_func_ppoll=no ac_cv_func_getentropy=no ac_cv_func_getrandom=no
export CC=dell-gcc AR=dell-ar RANLIB=dell-ranlib STRIP=dell-strip
./configure --host=arm-unknown-linux-gnu --build=x86_64-linux-gnu --prefix= --sysconfdir=/etc/ssh --bindir=/bin \
  --sbindir=/sbin --libexecdir=/libexec --with-privsep-path=/var/empty --with-pid-dir=/var/run \
  --with-default-path=/usr/bin:/bin:/usr/sbin:/sbin --with-xauth=no --with-mantype=man \
  --with-pam --with-sandbox=${SANDBOX:-rlimit} --with-ssl-dir=/out/ossl35 --without-openssl-header-check --without-zlib \
  --without-hardening --without-pie --disable-security-key --disable-pkcs11 --disable-lastlog --disable-utmp \
  --disable-utmpx --disable-wtmp --disable-wtmpx --disable-libutil --without-stackprotect \
  --with-cflags='-O2 -std=gnu99 -I/p/packages/include' > /tmp/log 2>&1 || { tail -20 /tmp/log; grep -nE 'error' config.log | tail -20; exit 1; }
sed -i 's/^LIBS=.*/& /' Makefile
L="-Wl,--exclude-libs,ALL"
mk() { make -j$JOBS LDFLAGS="-L. -Lopenbsd-compat -L/out/ossl35/lib $L" "$@" >> /tmp/log 2>&1 || { grep -E 'error|undefined|cannot find' /tmp/log | head -40; tail -5 /tmp/log; exit 1; }; }
mkdir /tmp/dl; for l in osi aim osAbs32 commonsvc logging; do ln -s /dell/lib/lib$l.so /tmp/dl/; done; L="$L -L/tmp/dl"
: > /tmp/log
# the same Dell libraries as Dell's sshd, for the one program that asks for the account's home
mk SSHDLIBS="-lpam -lcrypt -Wl,--allow-shlib-undefined -losi -laim -losAbs32 -lcommonsvc -llogging -lpthread" sshd-session
mk SSHDLIBS="-lpam -lcrypt" sshd sshd-auth ssh-keygen ssh scp sftp-server sftp
mkdir -p /out/openssh
for p in sshd sshd-session sshd-auth ssh-keygen ssh scp sftp sftp-server; do dell-strip -o /out/openssh/$p $p; done
cp config.h /out/openssh/; grep -E 'warning' /tmp/log | sort | uniq -c | sort -rn | head; ls -l /out/openssh
