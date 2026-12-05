#!/usr/bin/env python3
"""mknor.py OUT [UBOOT.IMG]: 16 MiB SPI flash, erased but for U-Boot and the Avocent record at
0x34000 (wpcm450_ps.h): made-up, locally administered MAC address, platform WHOV."""
import sys
nor = bytearray(b"\xff" * (16 << 20))
if len(sys.argv) > 2:
    u = open(sys.argv[2], "rb").read()
    nor[: len(u)] = u
mac = bytes.fromhex("0200001dac06")
ps = b"AVCT" + bytes([3, 0, 0, 0]) + (mac + b"\xff\xff") * 2 + bytes([1, 2, 0, 0xFF, 1, 0x13, 8, 0xFF]) + b"WHOV" + b"\xff"
nor[0x34000 : 0x34000 + len(ps)] = ps
open(sys.argv[1], "wb").write(nor)
