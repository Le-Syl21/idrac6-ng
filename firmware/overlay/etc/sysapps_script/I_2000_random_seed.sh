#!/bin/sh
# Kernel 2.6.23 starts /dev/urandom from nothing at each boot: carry a seed over in flash, and mix in
# what differs from one machine to another. Writing credits no entropy, by design.
S=/flash/data0/etc/random-seed
[ -s $S ] && cat $S > /dev/urandom
cat /proc/interrupts /proc/stat /proc/uptime /proc/meminfo /proc/diskstats /proc/net/dev 2>/dev/null > /dev/urandom
dd if=/dev/mtdblock0 bs=64k skip=3 count=1 2>/dev/null > /dev/urandom
# chmod: JFFS2 of this kernel stores modes without the umask
(umask 077; dd if=/dev/urandom of=$S.new bs=512 count=1 2>/dev/null && chmod 600 $S.new && mv -f $S.new $S)
