#!/usr/bin/env python3
"""busybox_config.py SRCDIR APPLETS: from a defconfig (.config in SRCDIR), keep only the applets listed
in the file APPLETS; print what could not be had."""
import re, subprocess, sys
from pathlib import Path
src = Path(sys.argv[1]); want = set(Path(sys.argv[2]).read_text().split())
sym = {}
for p in src.rglob("*.c"):
    for m in re.finditer(r"^//applet:IF_(\w+)\(\s*(?:IF_\w+\(\s*)*APPLET(?:_ODDNAME|_NOEXEC|_NOFORK|_SCRIPT)?\(\s*([^\s,]+)\s*,", p.read_text(errors="replace"), re.M):
        sym.setdefault(m[1], set()).add(m[2])
    # second-level: //applet:IF_FOO( IF_BAR(
cfg = (src / ".config").read_text()
have = set().union(*sym.values())
off = [s for s, a in sym.items() if not a & want]
for s in off:
    cfg = re.sub(rf"^CONFIG_{s}=y$", f"# CONFIG_{s} is not set", cfg, flags=re.M)
for s, a in sym.items():
    if a & want:
        cfg = re.sub(rf"^# CONFIG_{s} is not set$", f"CONFIG_{s}=y", cfg, flags=re.M)
def opt(name, val):
    global cfg
    line = f"# CONFIG_{name} is not set" if val == "n" else f"CONFIG_{name}={val}"
    cfg, n = re.subn(rf"^(# CONFIG_{name} is not set|CONFIG_{name}=.*)$", lambda m: line, cfg, flags=re.M)
    if not n:
        cfg += line + "\n"
for l in Path(sys.argv[3]).read_text().split("\n"):
    if l and not l.startswith("#"):
        opt(*l.split("=", 1))
(src / ".config").write_text(cfg)
print("not in this version:", " ".join(sorted(want - have)))
