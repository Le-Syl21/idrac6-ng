#!/usr/bin/env python3
"""Fetch Debian lenny's old-ABI ARM compiler into DIR/root (packages unpacked, no script run).

The SHA-256 of each package is checked against the archive's index (the index itself is not
verified: plain HTTP, no signature check).
"""
import gzip, hashlib, io, subprocess, sys, urllib.request
from pathlib import Path

BASE = "http://archive.debian.org/debian/"
WANT = ("gcc-4.3 cpp-4.3 gcc-4.3-base binutils libc6 libc6-dev linux-libc-dev libgcc1 libgomp1 "
        "libgmp3c2 libmpfr1ldbl zlib1g zlib1g-dev libstdc++6").split()
out = Path(sys.argv[1]); root = out / "root"; debs = out / "debs"
root.mkdir(parents=True, exist_ok=True); debs.mkdir(exist_ok=True)
index = gzip.decompress(urllib.request.urlopen(BASE + "dists/lenny/main/binary-arm/Packages.gz").read()).decode()
pk = {}
for block in index.split("\n\n"):
    f = dict(l.split(": ", 1) for l in block.splitlines() if ": " in l and not l.startswith(" "))
    if f.get("Package") in WANT:
        pk[f["Package"]] = f
for name in WANT:
    f = pk[name]; deb = debs / Path(f["Filename"]).name
    if not deb.exists():
        deb.write_bytes(urllib.request.urlopen(BASE + f["Filename"]).read())
    if hashlib.sha256(deb.read_bytes()).hexdigest() != f["SHA256"]:
        sys.exit(f"bad checksum: {deb}")
    subprocess.run(["dpkg-deb", "-x", deb, root], check=True)
    print(name, f["Version"])
