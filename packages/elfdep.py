#!/usr/bin/env python3
"""elfdep.py ROOTFS [LIB...]: without LIB, every shared library and how many ELF files need it; with
LIB (a SONAME, or a regular expression), its users and the symbols they take from it."""
import os, re, subprocess, sys
from pathlib import Path


def readelf(*a):
    return subprocess.run(["readelf", "-W", *a], capture_output=True, text=True, errors="replace").stdout


def load(root):
    out = {}
    for d, _, fs in os.walk(root):
        for f in fs:
            p = Path(d) / f
            if p.is_symlink() or not p.is_file():
                continue
            with open(p, "rb") as h:
                if h.read(4) != b"\x7fELF" or p.suffix == ".ko":
                    continue
            dyn = readelf("-d", str(p))
            need = re.findall(r"NEEDED\).*\[(.*?)\]", dyn)
            so = re.findall(r"SONAME\).*\[(.*?)\]", dyn)
            out[p] = (need, so[0] if so else p.name)
    return out


def syms(p):
    und, dfn = {}, {}
    for l in readelf("--dyn-syms", str(p)).splitlines():
        t = l.split()
        if len(t) >= 8 and t[0].rstrip(":").isdigit():
            n = t[7]
            base = n.split("@")[0]
            if t[6] == "UND":
                und[base] = n
            elif t[4] in ("GLOBAL", "WEAK"):
                dfn[base] = n
    return und, dfn


def main():
    root = Path(sys.argv[1])
    db = load(root)
    if len(sys.argv) == 2:
        c = {}
        for p, (need, so) in db.items():
            for n in need:
                c.setdefault(n, []).append(p)
        for n in sorted(c, key=lambda n: -len(c[n])):
            have = [str(p.relative_to(root)) for p, (_, so) in db.items() if so == n]
            print(f"{len(c[n]):4} {n:32} {have[0] if have else 'MISSING'}")
        for p, (_, so) in sorted(db.items()):
            if ".so" in p.name and so not in c:
                print(f"   0 {so:32} {p.relative_to(root)}")
        return
    for rx in sys.argv[2:]:
        lib = [p for p, (_, so) in db.items() if re.fullmatch(rx, so)]
        dfn = set()
        for p in lib:
            dfn |= set(syms(p)[1])
        print(f"== {rx}: {[str(p.relative_to(root)) for p in lib]}, {len(dfn)} exported")
        for p, (need, _) in sorted(db.items()):
            if any(re.fullmatch(rx, n) for n in need):
                u = sorted(set(syms(p)[0]) & dfn)
                print(f"{p.relative_to(root)} ({len(u)}): {' '.join(u)}")


main()
