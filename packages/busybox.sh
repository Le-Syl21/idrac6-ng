#!/bin/bash
# busybox.sh: BusyBox with the applets of Dell's 1.8.2 (busybox.applets), dynamic against Dell's libc.
# init, halt, reboot, poweroff, getty, login, telnetd and vlock stay Dell's: see docs/packages.md.
set -e
V=1.36.1; mkdir -p /tmp/b; tar xjf /p/work/pkg/dl/busybox-$V.tar.bz2 -C /tmp/b --strip-components=1; cd /tmp/b
# the fixes published after 1.36.1 (docs/packages.md), then ours
for p in /p/packages/patches/busybox-$V/*.patch /p/packages/patches/busybox-$V-idrac6.patch; do patch -s -p1 < $p; done
make HOSTCC=gcc CROSS_COMPILE=dell- defconfig > /tmp/log 2>&1 || { tail /tmp/log; exit 1; }
grep -vxE 'init|linuxrc|halt|reboot|poweroff|getty|login|telnetd|vlock|runlevel' /p/packages/busybox.applets > /tmp/applets
python3 /p/packages/busybox_config.py . /tmp/applets /p/packages/busybox.conf
(yes '' || true) | make HOSTCC=gcc oldconfig > /tmp/log 2>&1 || { tail /tmp/log; exit 1; }
make -k HOSTCC=gcc -j$JOBS busybox_unstripped > /tmp/log 2>&1 || { grep -E 'error|undefined|rror:' /tmp/log | sort | uniq -c | head -40; grep -E 'Error' /tmp/log; exit 1; }
mkdir -p /out/busybox; dell-strip -o /out/busybox/busybox busybox_unstripped; cp .config /out/busybox/config
ls -l /out/busybox
qemu-arm -L /dell /out/busybox/busybox --list > /out/busybox/applets
