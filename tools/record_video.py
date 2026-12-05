#!/usr/bin/env python3
"""record_video.py ACCESSFILE OUT SECONDS: record the raw video channel of an iDRAC6 console.

View only: sends the login, video enable, display area, keep-alives and acks, never a key, a
mouse event, a focus or a power message. Does not take over a console in use (share = 0: refused).
Protocol: vendor/idrac6-rs/docs/protocol.md and vendor/idrac6-modern (MIT).
OUT: "I6REC001", then records: ms u64, length u32, message (little endian).
"""
import os, re, socket, ssl, struct, sys, threading, time, urllib.parse, http.client
from pathlib import Path

host, user, password = Path(sys.argv[1]).read_text().split("\n")[:3]
out, seconds = Path(sys.argv[2]), float(sys.argv[3])
H = struct.Struct(">4sHH")

def context():
    c = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    c.check_hostname = False; c.verify_mode = ssl.CERT_NONE
    c.minimum_version = ssl.TLSVersion.MINIMUM_SUPPORTED
    c.set_ciphers("ALL:@SECLEVEL=0"); c.options |= 0x4
    return c

def web(method, path, body=None, headers={}):
    c = http.client.HTTPSConnection(host, 443, context=context(), timeout=25)
    h = dict(headers)
    if body is not None: h["Content-Type"] = "application/x-www-form-urlencoded"
    c.request(method, path, body, h); r = c.getresponse(); d = r.read().decode("utf-8", "replace"); c.close()
    return r, d

def recvn(s, n):
    b = b""
    while len(b) < n:
        d = s.recv(n - len(b))
        if not d: raise EOFError
        b += d
    return b

def channel(port, kind):
    s = socket.create_connection((host, port), timeout=20)
    s.sendall(b"APCP" + struct.pack(">IHHBBBBIB", 53, 0x100, 0, kind, 2, 34, 0, 5, 32) + os.urandom(32))
    h = recvn(s, 8); b = recvn(s, struct.unpack(">I", h[4:])[0] - 8)
    _, _, _, _, caps, newport, _ = struct.unpack(">HHBBIHB", b[:13])
    if newport: s.close(); s = socket.create_connection((host, newport), timeout=20)
    tls = not caps & 1 and caps & 4
    if tls: s = context().wrap_socket(s)
    print(f"channel {kind}: caps {caps} port {newport} {s.version() if tls else 'plain'}")
    return s

r, _ = web("GET", "/login.html"); cookie = (r.getheader("Set-Cookie") or "").split(";")[0]
r, t = web("POST", "/data/login", urllib.parse.urlencode({"user": user, "password": password}), {"Cookie": cookie})
m = re.search(r"ST1=(\w+),ST2=(\w+)", t)
if "<authResult>0<" not in t or not m: sys.exit("web login refused")
try:
    title = urllib.parse.quote("record")
    r, t = web("GET", f"/viewer.jnlp({host}@0@{title}@{int(time.time()*1000)}@ST1={m.group(1)})", headers={"Cookie": cookie})
    a = dict(re.findall(r"<argument>([^=<]+)=([^<]*)</argument>", t))
    if "user" not in a: sys.exit(f"no console arguments ({r.status}, {len(t)} bytes)")
    cs = channel(int(a.get("kmport", 5900)), 3)
    rnd = int.from_bytes(os.urandom(3), "big") % 10000000
    u, p = a["user"].encode(), a["passwd"].encode()
    lb = bytes([len(u)]) + u.ljust(96, b"\0") + bytes([len(p)]) + p.ljust(96, b"\0") + b"\0" * 8 + bytes([1, 0]) + struct.pack(">I", rnd) + b"\0"
    cs.sendall(H.pack(b"BEEF", 0x102, 8 + len(lb)) + lb)
    _, typ, ln = H.unpack(recvn(cs, 8)); b = recvn(cs, ln - 8)
    print(f"console login: type {typ:04x} status {b[0]}")
    if typ != 0x8305 or b[0]: sys.exit("console refused")
    vkey = struct.unpack(">I", b[4:8])[0]
    vs = channel(int(a.get("vport", 5900)), 4)
    vs.sendall(bytes([0, 0, 0, 0, 1, 1, 0, 16]) + struct.pack(">II", rnd, vkey))
    stop = threading.Event(); lock = threading.Lock(); kinds = {}
    def send(typ, body=b""):
        assert typ in (0x30E, 0x302, 0x304, 0x301, 0x400), hex(typ)   # view only
        with lock: cs.sendall(H.pack(b"BEEF", typ, 16) + body.ljust(8, b"\0"))
    def control():
        try:
            while not stop.is_set():
                _, t, n = H.unpack(recvn(cs, 8)); d = recvn(cs, n - 8)
                if t in (0x8200, 0x8201) and len(d) >= 4: print(f"{t:04x} size", struct.unpack(">HH", d[:4]))
                if t == 0x8301: print("server closes the session"); stop.set()
        except Exception as e:
            if not stop.is_set(): print("control ended", type(e).__name__); stop.set()
    def keep():
        while not stop.wait(2):
            try: send(0x400)
            except OSError: stop.set()
    threading.Thread(target=control, daemon=True).start(); threading.Thread(target=keep, daemon=True).start()
    cs.settimeout(None); vs.settimeout(3); t0 = time.monotonic(); n = 0; total = 0; packets = 0
    with out.open("wb") as f:
        f.write(b"I6REC001")
        while not stop.is_set() and time.monotonic() - t0 < seconds:
            try: h = recvn(vs, 8)
            except TimeoutError: continue
            except (EOFError, OSError) as e: print("video ended", e); break
            size = struct.unpack(">H", h[6:8])[0]
            if not 8 <= size <= 15000: print("bad length", size); break
            msg = h + recvn(vs, size - 8)
            f.write(struct.pack("<QI", int((time.monotonic() - t0) * 1000), len(msg)) + msg)
            k = h[5]; kinds[k] = kinds.get(k, 0) + 1; n += 1; total += len(msg); packets += 1
            if k == 0x84: send(0x30E, b"\1\1"); send(0x302, struct.pack(">HH", 1024, 768)); send(0x304); send(0x301)
            if packets >= 20:
                vs.sendall(H.pack(b"BEEF", 0, 16) + bytes([packets]) + b"\0" * 7); packets = 0
    stop.set()
    print(f"{n} messages, {total} bytes, types", {hex(k): v for k, v in sorted(kinds.items())})
    for s in (vs, cs): s.close()
finally:
    r, _ = web("GET", "/data/logout", headers={"Cookie": cookie, "ST2": m.group(2)}); print("logout", r.status)
