#!/usr/bin/env python3
"""mkfirmimg.py DELL_FIRMIMG KERNEL ROOTFS OUT: a firmimg.d6 with Dell's header (platform) and U-Boot, our
kernel and rootfs; offsets, sizes and CRC32s recomputed, and the version when one is given (major, minor,
build: header bytes 8-10). Writes a file, nothing else."""
import struct, sys, zlib


def build(src, kernel, rootfs, version=None):
    hdr = bytearray(src[:512])
    if zlib.crc32(src[4:512]) != struct.unpack_from("<I", src, 0)[0]:
        raise ValueError("bad header CRC in the source image")
    old = [struct.unpack_from("<III", hdr, 32 + 12 * i) for i in range(hdr[6])]
    if len(old) != 3 or old[0][0] != 512:
        raise ValueError("not the three images we know")
    for o, s, c in old:
        if zlib.crc32(src[o : o + s]) != c:
            raise ValueError("bad image CRC in the source image")
    body = bytearray()
    for i, p in enumerate((kernel, rootfs, src[old[2][0] : old[2][0] + old[2][1]])):
        body += bytes(-len(body) % 512)
        struct.pack_into("<III", hdr, 32 + 12 * i, 512 + len(body), len(p), zlib.crc32(p))
        body += p
    if version:
        hdr[8:11] = bytes(version)
    struct.pack_into("<I", hdr, 12, -(-(512 + len(body)) // 512) * 512)  # rounded up, as Dell's
    struct.pack_into("<I", hdr, 0, zlib.crc32(bytes(hdr[4:])))
    return bytes(hdr) + bytes(body)


if __name__ == "__main__":
    rd = lambda p: open(p, "rb").read()
    img = build(rd(sys.argv[1]), rd(sys.argv[2]), rd(sys.argv[3]))
    open(sys.argv[4], "wb").write(img)
    print(f"{sys.argv[4]}: {len(img)} bytes, header CRC {struct.unpack_from('<I', img)[0]:08x}")
