#!/usr/bin/env python3
"""capture.py ACCESSFILE OUTDIR [NAMES]: log in to an iDRAC6, read /data?get= names, log out.

Read only: never sends a set=. One session, one request at a time, a pause between them.
ACCESSFILE: host, user, password, one per line (kept out of git, mode 600).
NAMES: file with one property name per line; without it, only the login is tried.
"""
import http.client, json, re, ssl, sys, time, urllib.parse
from pathlib import Path

PAUSE = 1.5
host, user, password = Path(sys.argv[1]).read_text().split("\n")[:3]
out = Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
names = Path(sys.argv[3]).read_text().split() if len(sys.argv) > 3 else []
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
ctx.minimum_version = ssl.TLSVersion.MINIMUM_SUPPORTED
ctx.set_ciphers("ALL:@SECLEVEL=0"); ctx.options |= 0x4
cookie = ""; tokens = {}

def req(method, path, body=None):
    global cookie
    c = http.client.HTTPSConnection(host, 443, context=ctx, timeout=25)
    h = {"User-Agent": "Mozilla/5.0"}
    if cookie: h["Cookie"] = cookie
    if "ST2" in tokens: h["ST2"] = tokens["ST2"]
    if body is not None: h["Content-Type"] = "application/x-www-form-urlencoded"
    c.request(method, path, body, h); r = c.getresponse(); d = r.read()
    if v := r.getheader("Set-Cookie"): cookie = v.split(";")[0]
    tls = (c.sock.version(), c.sock.cipher()[0]) if c.sock else None
    c.close(); return r, d, tls

r, d, tls = req("GET", "/login.html")
print("login page", r.status, len(d), r.getheader("Server"), tls)
r, d, _ = req("POST", "/data/login", urllib.parse.urlencode({"user": user, "password": password}))
text = d.decode("utf-8", "replace")
result = re.search(r"<authResult>(\d+)", text)
print("login", r.status, "authResult", result and result.group(1), re.findall(r"<(\w+)>", text))
if not result or result.group(1) != "0": sys.exit("not logged in")
tokens.update(re.findall(r"(ST[12])=(\w+)", text))
log = {}
try:
    for i, n in enumerate(names):
        time.sleep(PAUSE)
        # POST, as Dell's pages do: GETs on /data made guiDataServer answer one request late, across
        # sessions, until a racreset (seen on two real iDRAC6, in September and on 2026-12-03). The witness, in
        # turn one of two keys, shows a late answer at once.
        mine, other = ("pwState", "fwVersion") if i % 2 else ("fwVersion", "pwState")
        r, d, _ = req("POST", f"/data?get={mine},{n}", "")
        t = d.decode("utf-8", "replace"); log[n] = {"status": r.status, "type": r.getheader("Content-Type"), "body": t}
        ok = r.status == 200 and f"<{mine}>" in t and f"<{other}>" not in t.replace("<sensor><fwVersion>", "")
        if mine == "pwState" and f"<{mine}>" in t: ok = r.status == 200   # PSUs have a fwVersion too
        print(f"{n:60} {r.status} {len(d):6} {'ok' if ok else 'NOT MINE'}", flush=True)
        if not ok: print("stopping: not this request's answer"); break
finally:
    time.sleep(PAUSE)
    try: r, d, _ = req("GET", "/data/logout"); print("logout", r.status)
    except OSError as e: print("logout error", e)
    (out / "get.json").write_text(json.dumps(log, indent=1, ensure_ascii=False))
