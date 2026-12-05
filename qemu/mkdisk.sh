#!/bin/bash
# mkdisk.sh IMGDIR OUT: 1 GiB card laid out as Dell's U-Boot does (kernel 8, rootfs 56, kernel 8,
# extended: rootfs 56, scratchpad 64, OEM the rest). Sparse.
set -e
rm -f "$2"; truncate -s 1G "$2"
sfdisk -q "$2" <<END
label: dos
start=2048, size=16384, type=83
start=18432, size=114688, type=83
start=133120, size=16384, type=83
start=149504, type=5
start=151552, size=114688, type=83
start=268288, size=131072, type=83
start=401408, type=83
END
dd if="$1/kernel.img" of="$2" bs=512 seek=2048 conv=notrunc status=none
dd if="$1/rootfs.img" of="$2" bs=512 seek=18432 conv=notrunc status=none
dd if="$1/rootfs.img" of="$2" bs=512 seek=151552 conv=notrunc status=none
