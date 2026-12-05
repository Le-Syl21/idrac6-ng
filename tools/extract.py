#!/usr/bin/env python3
"""extract.py DUP.BIN OUTDIR: unpack a Dell Linux update package and its firmimg.d6.

Reads only: nothing of the package is executed. Checks the CRC32s of the .d6.
Header layout from OpeniDrac/firmimg (firmimg.h); all fields little-endian.
"""
import io, struct, sys, tarfile, zlib
from pathlib import Path

dup, out = Path(sys.argv[1]).read_bytes(), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)

d6 = None
pos = 0
while (pos := dup.find(b"\x1f\x8b\x08", pos)) >= 0:
    try:
        raw = zlib.decompressobj(31).decompress(dup[pos:])
        tar = tarfile.open(fileobj=io.BytesIO(raw))
        members = tar.getmembers()
    except (zlib.error, tarfile.TarError, EOFError):
        pos += 1
        continue
    print(f"archive at {pos:#x}: {len(members)} members, {len(raw)} bytes")
    for m in members:
        print(f"  {m.size:>10} {m.name}")
        if m.isfile() and m.name.endswith(".d6"):
            d6 = tar.extractfile(m).read()
    pos += 1
    if d6:
        break
if d6 is None:
    sys.exit("no .d6 found")
(out / "firmimg.d6").write_bytes(d6)

crc, ver, kind, n, _, v, sub, build = struct.unpack_from("<I8B", d6, 0)[:8]
print(f"d6: {len(d6)} bytes, header v{ver}, type {kind}, {n} images, firmware {v}.{sub} build {build}")
print(f"header CRC {crc:08x}: {'OK' if zlib.crc32(d6[4:512]) == crc else 'BAD'}")
print("header:", d6[:80].hex(" "))
# the image table follows the fixed header; find it by the first offset (512)
table = d6.index(struct.pack("<I", 512), 4, 512)
for i, name in zip(range(n), ("kernel", "rootfs", "uboot")):
    off, size, c = struct.unpack_from("<III", d6, table + 12 * i)
    img = d6[off : off + size]
    print(f"{name}: offset {off:#x} size {size} CRC {'OK' if zlib.crc32(img) == c else 'BAD'} magic {img[:4].hex()}")
    (out / f"{name}.img").write_bytes(img)
