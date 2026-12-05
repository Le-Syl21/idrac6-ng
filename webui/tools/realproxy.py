#!/usr/bin/env python3
"""realproxy.py ACCESSFILE NAMES OUTDIR [--port N]: the web pages on 127.0.0.1 against a real iDRAC6, reads only.

ACCESSFILE: the host on the first line (the rest is not read). NAMES: output of names.mjs.
Sends: one login, its logout, POST /data?get= with names of NAMES that are not in SKIP, nothing else.
One request at a time, 1.5 s apart, one session. Every request is followed by a witness, fwVersion and
pwState in turn (tools/capture.py puts it in the same request). A wrong witness, a status other than 200 (401 at login excepted)
or a network error stops everything for good but the logout, also sent when the program ends.
Raw answers go to OUTDIR (mode 700), never the login. /test/witness asks the two witnesses alone."""
import http.client, json, os, re, signal, sys, time
from pathlib import Path
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import serve

PAUSE = 1.5
# Raw or too long answers, names that killed or could kill Dell's server in QEMU, names not sure: never sent.
SKIP = re.compile(r"certificate|csv|csr\Z|download|vmstart|capturefile|textdata|bindata|viewer|kmc|kms|sshkey|diag|preview|"
                  r"activesessions|fwprogress|fwupdate\Z|rollback", re.I)
NEVER = re.compile(r"(?:\A|(?<=[a-z0-9_]))(?:Set|Clear|Test|Ping|Trace|Kill|Reset)(?![a-z])|set\Z|\A(?:set|clear|test|ping|trace|kill|reset)|[Rr]eset|[Pp]ing|[Tt]race|[Cc]lear")
WITNESS = ("fwVersion", "pwState")

class Real(serve.Proxy):
    writes = False
    def __init__(self, host, names, out):
        super().__init__(443)
        self.host, self.names, self.out = host, names, out
        self.last = 0.0; self.n = 0; self.stopped = None; self.session = None; self.skipped = set(); self.asked = set(); self.version = None; self.configs = []
    def wire(self, method, path, body, headers):
        time.sleep(max(0, PAUSE - (time.monotonic() - self.last)))
        c = http.client.HTTPSConnection(self.host, 443, context=self.ctx, timeout=600)
        try:
            c.request(method, path, body, headers); r = c.getresponse()
            return r.status, r.getheader("Set-Cookie"), r.getheader("Content-Type"), r.read()
        finally: c.close(); self.last = time.monotonic()
    def stop(self, why):
        if not self.stopped: self.stopped = why; print("STOPPED:", why, file=sys.stderr, flush=True)
    def req(self, method, path, body, headers):
        with self.lock:
            no = lambda why: (403, None, "text/plain", why.encode())
            if method == "GET" and path == "/data/logout": return self.logout()
            if self.stopped: return 503, None, "text/plain", self.stopped.encode()
            try:
                if method == "POST" and path == "/data/login":
                    return self.login(body, headers) if not self.session else no("one session at a time")
                q = serve.unquote(path)
                if method != "POST" or body or not q.startswith("/data?get=") or not self.session: return no("refused")
                return self.get(q[10:].split(","))
            except OSError as e: self.stop(type(e).__name__)
            except http.client.HTTPException as e: self.stop(type(e).__name__)
            return 502, None, "text/plain", b"stopped"
    def login(self, body, headers):
        h = {"Content-Type": "application/x-www-form-urlencoded"}
        if headers.get("Cookie"): h["Cookie"] = headers["Cookie"]
        st, setc, ct, d = self.wire("POST", "/data/login", body, h)
        if st not in (200, 401): self.stop(f"login {st}")
        m = re.search(rb"ST2=(\w{8,64})", d)
        if st == 200 and m: self.session = {"Cookie": (setc or h.get("Cookie", "")).split(";")[0], "ST2": m[1].decode()}
        return st, setc, ct, d
    def logout(self):
        s, self.session = self.session, None
        if not s: return 200, None, "text/html", b""
        try: r = self.wire("GET", "/data/logout", None, s)
        except (OSError, http.client.HTTPException) as e: self.stop("logout " + type(e).__name__); return 502, None, "text/plain", b""
        print("logout", r[0], file=sys.stderr, flush=True); return r
    def get(self, want):
        if any(n not in self.names for n in want): return 403, None, "text/plain", b"not a name of the pages"
        bad = [n for n in want if SKIP.search(n) or NEVER.search(n)]; self.skipped.update(bad)
        names = [n for n in want if n not in bad]
        if not names: return 403, None, "text/plain", b"skipped"
        if "GetInvConfig" in names:   # starts a collection: rarely
            if len(self.configs) > 4: return 403, None, "text/plain", b"too often"
            if self.configs: time.sleep(max(0, 60 - (time.monotonic() - self.configs[-1])))
            self.configs.append(time.monotonic())
        ask = names
        self.asked.update(ask)
        t = time.monotonic()
        st, setc, ct, d = self.wire("POST", "/data?get=" + ",".join(ask), "", {"Content-Type": "application/x-www-form-urlencoded", **self.session})
        self.n += 1; t = round(time.monotonic() - t, 1)
        f = os.open(self.out / f"r{int(time.time())}-{self.n:04d}.json", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(f, "w") as o: json.dump({"want": want, "ask": ask, "status": st, "seconds": t, "body": d.decode("utf-8", "replace")}, o)
        if st != 200: self.stop(f"status {st}")
        elif not self.witness(): return 503, None, "text/plain", b"shifted"
        return st, setc, ct, d
    # Alone, not in the same request: names change each other's answer ("x,user" has no user, "user,x" has).
    def witness(self):
        w, other = WITNESS[self.n % 2], WITNESS[(self.n + 1) % 2]
        st, _, _, d = self.wire("POST", "/data?get=" + w, "", {"Content-Type": "application/x-www-form-urlencoded", **self.session})
        m = re.match(rb"\s*(?:<\?xml[^>]*>\s*)?<root>\s*<%s>([^<]*)</%s>" % (w.encode(), w.encode()), d)
        if m and w == "fwVersion": m, self.version = (m, m[1]) if self.version in (None, m[1]) else (None, self.version)
        if st != 200 or not m or b"<%s>" % other.encode() in d: self.stop(f"shifted answer, witness {st}"); return False
        return True

class H(serve.H):
    may_write = False
    def do_POST(self):
        if self.path == "/test/witness" and self.local():
            b = self.server.backend
            r = [b.req("POST", "/data?get=" + w, "", {})[0] for w in WITNESS]
            return self.send(200, json.dumps({"witness": r, "stopped": b.stopped, "requests": b.n, "skipped": sorted(b.skipped), "asked": len(b.asked)}))
        super().do_POST()
    def do_GET(self):
        if self.path.startswith(("/csvdata", "/capconsole")): return self.send(403)
        super().do_GET()

if __name__ == "__main__":
    a = sys.argv; port = int(a[a.index("--port") + 1]) if "--port" in a else 8611
    os.umask(0o077); out = Path(a[3]); out.mkdir(mode=0o700, exist_ok=True); out.chmod(0o700)
    b = Real(Path(a[1]).read_text().split("\n")[0].strip(), set(Path(a[2]).read_text().split()), out)
    s = serve.make(port, b); s.RequestHandlerClass = H
    def end(*_): raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, end)
    print(f"http://127.0.0.1:{port}/", file=sys.stderr, flush=True)
    try: s.serve_forever()
    except KeyboardInterrupt: pass
    finally:
        with b.lock: b.logout()
        print("skipped:", *sorted(b.skipped), "\nasked:", *sorted(b.asked), file=sys.stderr, flush=True)
