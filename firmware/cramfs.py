"""Read and write cramfs images (little endian), keeping mode, uid and gid, which an unpacked tree loses.

Tree: {path bytes: Node}; the root is b"". Nothing is executed, no root rights needed."""
import stat, struct, zlib
from concurrent.futures import ThreadPoolExecutor

MAGIC, BLK = 0x28CD3D45, 4096


class Node:
    __slots__ = ("mode", "uid", "gid", "rdev", "data")

    def __init__(self, mode, uid=0, gid=0, data=b"", rdev=0):
        self.mode, self.uid, self.gid, self.data, self.rdev = mode, uid, gid, data, rdev

    def copy(self):
        return Node(self.mode, self.uid, self.gid, self.data, self.rdev)


def _inode(b, o):
    a, s, n = struct.unpack_from("<III", b, o)
    return a & 0xFFFF, a >> 16, s & 0xFFFFFF, s >> 24, (n & 63) * 4, (n >> 6) * 4


def read(img):
    magic, size, flags, _ = struct.unpack_from("<IIII", img, 0)
    if magic != MAGIC:
        raise ValueError("not a little endian cramfs")
    if flags & 1:
        crc = struct.unpack_from("<I", img, 32)[0]
        if zlib.crc32(img[:32] + b"\0\0\0\0" + img[36:size]) != crc:
            raise ValueError("bad cramfs CRC")
    tree = {}

    def data(off, size):
        n = -(-size // BLK)
        ends = struct.unpack_from(f"<{n}I", img, off)
        out, start = [], off + 4 * n
        for i, e in enumerate(ends):
            want = min(BLK, size - i * BLK)
            blk = zlib.decompress(img[start:e]) if e > start else bytes(want)
            if len(blk) != want:
                raise ValueError("short block")
            out.append(blk)
            start = e
        return b"".join(out)

    def walk(o, path):
        mode, uid, size, gid, nl, off = _inode(img, o)
        nd = tree[path] = Node(mode, uid, gid)
        if stat.S_ISDIR(mode):
            p, end = off, off + size
            while p < end:
                nl = _inode(img, p)[4]
                name = img[p + 12 : p + 12 + nl].rstrip(b"\0")
                walk(p, path + b"/" + name if path else name)
                p += 12 + nl
        elif stat.S_ISREG(mode) or stat.S_ISLNK(mode):
            nd.data = data(off, size) if size else b""
        else:
            nd.rdev = size

    walk(64, b"")
    return tree


def write(tree, name=b"Compressed", edition=0):
    """The image: directories breadth first as mkcramfs does, equal contents stored once."""
    kids = {}
    for p in tree:
        if p:
            d, _, n = p.rpartition(b"/")
            kids.setdefault(d, []).append(n)
    for d in kids:
        if d not in tree or not stat.S_ISDIR(tree[d].mode):
            raise ValueError(f"{d!r} is not a directory")
        kids[d].sort()
    out = bytearray(76)
    pos, sizes, order, stack = {b"": 64}, {}, [], [b""]
    dirs = {}
    while stack:
        d = stack.pop()
        dirs[d] = len(out)
        start = len(out)
        sub = []
        for n in kids.get(d, []):
            p = d + b"/" + n if d else n
            nn = n + bytes(-len(n) % 4)
            pos[p] = len(out)
            out += bytes(12) + nn
            if stat.S_ISDIR(tree[p].mode):
                sub.append(p)
        sizes[d] = len(out) - start
        stack.extend(reversed(sub))
    uniq = {}
    for p in sorted(tree):
        nd = tree[p]
        if (stat.S_ISREG(nd.mode) or stat.S_ISLNK(nd.mode)) and nd.data:
            uniq.setdefault(nd.data, None)

    def comp(d):
        # a zero block is a hole (the kernel reads it without zlib)
        return [b"" if not any(d[i : i + BLK]) else zlib.compress(d[i : i + BLK], 9) for i in range(0, len(d), BLK)]

    keys = list(uniq)
    with ThreadPoolExecutor() as ex:
        for k, blocks in zip(keys, ex.map(comp, keys)):
            off = len(out)
            table, end = [], off + 4 * len(blocks)
            for b in blocks:
                end += len(b)
                table.append(end)
            out += struct.pack(f"<{len(table)}I", *table) + b"".join(blocks)
            out += bytes(-len(out) % 4)
            uniq[k] = off
    for p, nd in tree.items():
        n = p.rpartition(b"/")[2]
        nl = (len(n) + 3) // 4 if p else 0
        if stat.S_ISDIR(nd.mode):
            size, off = sizes[p], dirs[p] if sizes[p] else 0
        elif stat.S_ISREG(nd.mode) or stat.S_ISLNK(nd.mode):
            size, off = len(nd.data), uniq[nd.data] if nd.data else 0
        else:
            size, off = nd.rdev, 0
        struct.pack_into("<III", out, pos[p], nd.mode | nd.uid << 16, size | nd.gid << 24, nl | (off // 4) << 6)
    out += bytes(-len(out) % BLK)
    blocks = sum(-(-len(n.data) // BLK) for n in tree.values())
    struct.pack_into("<IIII16sIIII16s", out, 0, MAGIC, len(out), 3, 0, b"Compressed ROMFS", 0, edition, blocks, len(tree), name)
    struct.pack_into("<I", out, 32, zlib.crc32(out))
    return bytes(out)
