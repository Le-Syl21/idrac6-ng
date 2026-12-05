#!/bin/bash
# cc.sh TOOLCHAIN_ROOT DELL_ROOTFS: in the idrac6-tc image, make /opt/dell/bin/dell-{gcc,ar,...}: the
# OABI compiler, soft float, linking against the shared libraries of Dell's own rootfs (glibc 2.3.6,
# libgcc_s, PAM...) instead of Debian's glibc 2.7. Headers stay Debian's: a function Dell's libc
# lacks is a link error. Static programs use oabi-gcc (toolchain/wrap.sh).
set -e
R=$1 D=$2 S=/opt/dell/lib; G=$R/usr/lib/gcc/arm-linux-gnu/4.3
sh "$(dirname "$0")/../toolchain/wrap.sh" "$R"
mkdir -p /opt/dell/bin $S
cp $R/usr/lib/{crt1.o,crti.o,crtn.o,libc_nonshared.a} $S/
echo "GROUP ( $D/lib/libc.so.6 $S/libc_nonshared.a )" > $S/libc.so
for l in m:libm.so.6 pthread:libpthread.so.0 dl:libdl.so.2 crypt:libcrypt.so.1 resolv:libresolv.so.2 \
         util:libutil.so.1 rt:librt.so.1 nsl:libnsl.so.1 gcc_s:libgcc_s.so.1 pam:libpam.so.0 pam_misc:libpam_misc.so.0 \
         osi:libosi.so.1 sasl2:libsasl2.so.2; do
  ln -sf $D/lib/${l#*:} $S/lib${l%%:*}.so
done
# Kernel 2.6.23 has no F_DUPFD_CLOEXEC (2.6.24; EINVAL) and ignores O_CLOEXEC: hide them, so that programs
# fall back to fcntl(F_SETFD).
mkdir -p /opt/dell/include/bits
{ cat $R/usr/include/bits/fcntl.h; printf '#undef F_DUPFD_CLOEXEC\n#undef O_CLOEXEC\n#define O_CLOEXEC 0\n'; } > /opt/dell/include/bits/fcntl.h
cat > /opt/dell/bin/dell-gcc <<END
#!/bin/bash
E=(); A=()
for a in "\$@"; do case \$a in
  -shared) E+=(\${NODEFS:--Wl,-z,defs}); A+=("\$a");;
  -static-pie|-pie|-fstack-protector*|-Wl,-z,retpolineplt) ;;
  *) A+=("\$a");; esac; done
exec qemu-arm -L $R $R/usr/bin/gcc-4.3 -B$S/ -B/opt/oabi/libexec/ -B$G/ -isystem /opt/dell/include -isystem $G/include -isystem $G/include-fixed -isystem $R/usr/include -L$S -L$G -msoft-float -march=armv5te -D_GNU_SOURCE -Wl,--no-warn-mismatch -Wl,-rpath-link,$D/lib "\${E[@]}" "\${A[@]}"
END
for t in ar ranlib strip nm objdump ld as; do ln -sf /opt/oabi/bin/oabi-$t /opt/dell/bin/dell-$t; done
chmod +x /opt/dell/bin/dell-gcc
# Soft-float helpers: Dell's libgcc_s, only if used (Debian's libgcc.a is for FPA); GCC 4.3 wants two
# that GCC 3.4 had not.
cat > /tmp/fl.c <<END
__attribute__((visibility("hidden"))) double __floatunsidf(unsigned x) { return (double)(int)(x >> 1) * 2.0 + (double)(int)(x & 1); }
__attribute__((visibility("hidden"))) float __floatunsisf(unsigned x) { return (float)((double)(int)(x >> 1) * 2.0 + (double)(int)(x & 1)); }
END
/opt/dell/bin/dell-gcc -O2 -fPIC -c -o /tmp/fl.o /tmp/fl.c
/opt/dell/bin/dell-ar rc $S/libfl2.a /tmp/fl.o
echo "GROUP ( $S/libfl2.a AS_NEEDED ( $D/lib/libgcc_s.so.1 ) )" > $S/libfloat.so
