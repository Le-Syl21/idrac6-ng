#!/usr/bin/env python3
"""abi.py ROOTFS OLD.so NEW.so: compare the dynamic symbols of two libraries. Symbols lost (and who in
ROOTFS imports them), functions that became data or back, objects whose size changed, symbol versions,
SONAME, NEEDED. Exit status 1 if a program or library of ROOTFS would miss a symbol or a version."""
import os, re, subprocess, sys
from pathlib import Path


def re_(*a):
    return subprocess.run(["readelf", "-W", *a], capture_output=True, text=True, errors="replace").stdout


def exports(p):
    out = {}
    for l in re_("--dyn-syms", p).splitlines():
        t = l.split()
        if len(t) >= 8 and t[0].rstrip(":").isdigit() and t[6] != "UND" and t[4] in ("GLOBAL", "WEAK"):
            n = t[7]
            out[n.split("@")[0]] = (t[3], int(t[2], 0), n)
    return out


def dyn(p):
    d = re_("-d", p)
    return re.findall(r"SONAME\).*\[(.*?)\]", d), re.findall(r"NEEDED\).*\[(.*?)\]", d)


root, old, new = sys.argv[1:4]
a, b = exports(old), exports(new)
so, _ = dyn(old)
print("soname", so, dyn(new)[0], "needed", dyn(old)[1], "->", dyn(new)[1])
print(f"{len(a)} -> {len(b)} symbols, {len(set(a) - set(b))} lost, {len(set(b) - set(a))} new")
lost = {n for n in set(a) - set(b) if n not in ("_init", "_fini") and not n.startswith("__")}
verlost = {n for n in a if n in b and "@" in b[n][2] and "@" in a[n][2] and a[n][2].split("@")[-1] != b[n][2].split("@")[-1]}
sized = [(n, a[n][1], b[n][1]) for n in a if n in b and a[n][0] == "OBJECT" and b[n][0] == "OBJECT" and a[n][1] != b[n][1]]
kind = [n for n in a if n in b and (a[n][0] == "OBJECT") != (b[n][0] == "OBJECT")]
used, users = {}, 0
for d, _, fs in os.walk(root):
    for f in fs:
        p = Path(d) / f
        if p.is_symlink() or not p.is_file() or p.suffix == ".ko":
            continue
        with open(p, "rb") as h:
            if h.read(4) != b"\x7fELF":
                continue
        s, need = dyn(str(p))
        if so and s == so:
            continue
        direct = bool(so) and so[0] in need
        users += direct
        for l in re_("--dyn-syms", str(p)).splitlines():
            t = l.split()
            if len(t) >= 8 and t[6] == "UND":
                n = t[7].split("@")[0]
                if n in a:
                    used.setdefault(n, []).append(str(p.relative_to(root)))
print(f"{users} files need it, {len(used)} of its symbols are imported by some file")
bad = 0
for n in sorted(lost):
    if n in used:
        bad += 1
        print("LOST AND USED:", n, used[n][:4])
for n in sorted(verlost):
    print("version changed:", a[n][2], b[n][2])
    bad += n in used
print("imported objects that changed size:", [s for s in sized if s[0] in used])
print("imported symbols that changed kind:", [k for k in kind if k in used])
print("lost, used by nobody:", " ".join(sorted(x for x in lost if x not in used))[:1500])
sys.exit(1 if bad else 0)
