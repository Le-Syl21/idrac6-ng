#!/bin/bash
# mkinitrd.sh ROOTFS.IMG KERNELDIR LABDIR OUT: Dell's cramfs + /init + LABDIR as /lab, as an initramfs.
set -e
T=$(mktemp -d); fsck.cramfs --extract=$T/r "$1" >/dev/null 2>&1 || true
cp -a "$3" $T/r/lab; cp "$(dirname "$0")/init" $T/r/init; chmod 755 $T/r/init
find "$2" \( -name mii.ko -o -name smc91x.ko \) -exec cp {} $T/r/lab/ \;
[ -e $T/r/dev/console ] || mknod $T/r/dev/console c 5 1
for d in "null 1 3" "zero 1 5" "random 1 8" "urandom 1 9" "tty 5 0" "ptmx 5 2"; do set -- $d "$4"; rm -f $T/r/dev/$1; mknod -m 666 $T/r/dev/$1 c $2 $3; done
(cd $T/r && find . | cpio -o -H newc --quiet | gzip -1)
