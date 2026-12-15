#!/usr/bin/env python3
"""verify.py DELL_FIRMIMG NEW_FIRMIMG: what must not differ, and what must hold, in an image made by build.py.
Reads two files, nothing else. Exit status 0 only if every check passes."""
import hashlib, struct, sys, zlib
from pathlib import Path

import cramfs
import re

# build.py's VERSION, read as text: build.py runs when imported
VERSION = tuple(int(x) for x in re.search(r"^VERSION = \((\d+), (\d+), (\d+)\)", (Path(__file__).parent / "build.py").read_text(), re.M).groups())

DELL_SHA256 = "f3c0ef5f2cf522841922334dca9b3fe92066d9dca621984c6e213aa151a38093"
PART = {"kernel": 8 << 20, "rootfs": 56 << 20, "uboot": 512 << 10}
bad = 0


def check(ok, what):
    global bad
    bad += not ok
    print("ok  " if ok else "FAIL", what)


def parse(d, who):
    h = d[:512]
    check(zlib.crc32(h[4:]) == struct.unpack_from("<I", h, 0)[0], f"{who}: header CRC {struct.unpack_from('<I', h)[0]:08x}")
    n = h[6]
    check(n == 3, f"{who}: three images")
    e = [struct.unpack_from("<III", h, 32 + 12 * i) for i in range(3)]
    parts = []
    for name, (o, s, c) in zip(("kernel", "rootfs", "uboot"), e):
        p = d[o : o + s]
        check(len(p) == s and zlib.crc32(p) == c, f"{who}: {name} at {o}, {s} bytes, CRC {c:08x}")
        parts.append(p)
    check(all(o % 512 == 0 for o, _, _ in e) and e[0][0] == 512 and all(e[i][0] + e[i][1] <= e[i + 1][0] for i in (0, 1)),
          f"{who}: images on 512-byte borders, in order, not overlapping")
    check(e[2][0] + e[2][1] <= len(d) and struct.unpack_from("<I", h, 12)[0] >= e[2][0] + e[2][1] and
          struct.unpack_from("<I", h, 12)[0] == -(-(e[2][0] + e[2][1]) // 512) * 512, f"{who}: total size field")
    return h, parts


old, new = (Path(p).read_bytes() for p in sys.argv[1:3])
check(hashlib.sha256(old).hexdigest() == DELL_SHA256, "Dell's firmimg.d6 2.92 is the one this was made for")
(ho, po), (hn, pn) = parse(old, "Dell"), parse(new, "new")
check(po[0] == pn[0], "kernel: bytes identical to Dell's, sha256 " + hashlib.sha256(pn[0]).hexdigest())
check(po[2] == pn[2], "uboot: bytes identical to Dell's, sha256 " + hashlib.sha256(pn[2]).hexdigest())
a, b = bytearray(ho), bytearray(hn)
for x in (a, b):  # CRC, total size, offset + size + CRC of rootfs, offset of uboot
    x[0:4] = x[12:16] = bytes(4)
    x[44:56] = bytes(12)
    x[56:60] = bytes(4)
    x[8:11] = bytes(3)  # version, checked below
check(a == b, "header: nothing else differs (platform, reserved bytes)")
ours = hn[8:12] != ho[8:12]
check(hn[8:12] in (ho[8:12], bytes((*VERSION, 0))), "header: version bytes " + hn[8:12].hex() + (" (ours, %d.%02d build %02d)" % VERSION if ours else " (Dell's)"))
# Dell's updater reads only the minor number (byte 9): 40 or less hangs on revision II boards, below 65 is refused
# with Westmere CPUs, 79 or less is refused when downgrades are blocked. Above Dell's 92 passes everywhere.
check(hn[9] >= 92, f"header: minor number {hn[9]}, accepted by Dell's updater on every board (needs 92 or more)")
check(b"WHOV" in hn and hn.index(b"WHOV") == ho.index(b"WHOV"), "header: platform WHOV")
for n, p in zip(PART, pn):
    check(len(p) <= PART[n], f"{n}: {len(p)} of {PART[n]} bytes, {PART[n] - len(p)} free")
t, o = cramfs.read(pn[1]), cramfs.read(po[1])
check(bool(t), f"rootfs: cramfs reads back with its CRC, {len(t)} entries")
for f in (b"etc/pm.conf", b"etc/inittab", b"etc/init.d/rcS"):
    check(f in t and t[f].data == o[f].data, f"{f.decode()} is Dell's")
fv, fo = t[b"etc/fw_ver"].data.split(b"\n"), o[b"etc/fw_ver"].data.split(b"\n")
check(fv[1:] == fo[1:] and fv[0] == (b"%d.%02d.%02d" % tuple(hn[8:11]) if ours else fo[0]),
      "etc/fw_ver: " + fv[0].decode() + ", as the header says; the rest is Dell's")
gone = sorted(k.decode() for k in o if k not in t)
ch = sorted(k.decode() for k in o if k in t and (o[k].data, o[k].mode, o[k].uid, o[k].gid, o[k].rdev) != (t[k].data, t[k].mode, t[k].uid, t[k].gid, t[k].rdev))
add = sorted(k.decode() for k in t if k not in o)
print(f"files: {len(gone)} removed, {len(ch)} changed, {len(add)} added")
if "-v" in sys.argv:
    for s, l in (("-", gone), ("*", ch), ("+", add)):
        for x in l:
            print(s, x)
print("sha256", hashlib.sha256(new).hexdigest(), sys.argv[2])
sys.exit(bool(bad))
