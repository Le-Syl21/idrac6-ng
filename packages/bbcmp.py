#!/usr/bin/env python3
"""bbcmp.py ROOTFS OLD NEW: compare two ARM BusyBox binaries with qemu-arm: applets, then for every
applet the options of its usage text, marking those Dell's shell scripts in ROOTFS really use."""
import os, re, subprocess, sys
from pathlib import Path
root, old, new = sys.argv[1:4]
KEPT = set("init linuxrc halt reboot poweroff getty login telnetd vlock".split())


def run(bb, *a):
    r = subprocess.run(["qemu-arm", "-L", root, bb, *a], capture_output=True, text=True, errors="replace", timeout=60, stdin=subprocess.DEVNULL)
    return r.stdout + r.stderr


def applets(bb):
    return set(run(bb).split("Currently defined functions:")[1].replace(",", " ").split())


def opts(t):
    t = t.split("Usage:", 1)[-1]
    s = set(re.findall(r"(?:^|[\s\[|,])-([A-Za-z0-9])\b", t))
    for m in re.findall(r"\[-([A-Za-z0-9]{2,})\]", t):
        s |= set(m)
    return s, set(re.findall(r"--([a-z][a-z-]+)", t))


o, n = applets(old), applets(new)
print("applets", len(o), "->", len(n))
print("only old, served by Dell's binary:", *sorted((o - n) & KEPT))
print("only old, gone:", *sorted(o - n - KEPT))
print("only new:", *sorted(n - o))
used = {}
for d, _, fs in os.walk(root):
    for f in fs:
        p = Path(d) / f
        if p.is_symlink() or not p.is_file() or p.stat().st_size > 300000:
            continue
        t = p.read_bytes()
        if not (t.startswith(b"#!") or f.endswith((".sh", ".startup", ".script")) or f in ("rcS", "inittab")) or b"perl" in t[:40]:
            continue
        for l in t.decode(errors="replace").splitlines():
            l = l.split("#", 1)[0] if l.lstrip().startswith("#") else l
            for m in re.finditer(r"(?:^|[|;&`(!]|\bthen|\bdo|\belse|\bif|\bwhile|\bxargs|\bexec|&&|\|\|)\s*(?:/(?:usr/)?s?bin/)?([\w\[.-]+)((?:\s+-[\w-]+)+)", l):
                if m[1] in o:
                    used.setdefault(m[1], {}).setdefault(m[2].strip(), set()).add(str(p.relative_to(root)))
bad = 0
for a in sorted(o & n):
    so, lo = opts(run(old, a, "--help"))
    sn, ln = opts(run(new, a, "--help"))
    gone = so - sn
    u = {}
    for w, files in used.get(a, {}).items():
        for tok in w.split():
            if tok.startswith("--"):
                if tok[2:] not in ln:
                    u.setdefault(tok, set()).update(files)
            elif a not in ("kill", "head", "tail", "[", "test", "find", "killall"):
                # letters up to one that takes an argument; only those the old usage knew
                for c in tok[1:]:
                    if c not in sn:
                        u.setdefault("-" + c, set()).update(files)
    if gone or u:
        print(f"{a}: gone from usage: {''.join(sorted(gone)) or '-'}" + (f"   USED: {{ {', '.join(k + ' ' + str(sorted(v)[:3]) for k, v in u.items())} }}" if u else ""))
