"""wsprobe.py WEB_PORT RELAY_PORT [USER PASSWORD]: the path of the console page, without a browser.
Logs in to the web server, takes the console tokens from viewer.jnlp, opens the relay's WebSocket over TLS,
sends them, and reports what comes back (hello, power, video messages); then asks for the virtual media
credentials and logs in to virtual media through a second WebSocket. Python standard library only.
Prints lines "ok ..." or "FAIL ..."; exit status = number of failures."""
import base64, http.client, json, os, re, socket, ssl, struct, sys, time

web, relay = int(sys.argv[1]), int(sys.argv[2])
user, password = (sys.argv[3], sys.argv[4]) if len(sys.argv) > 4 else ("root", "calvin")
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE
fails = 0


def say(good, text):
    global fails
    print(("ok   " if good else "FAIL ") + text, flush=True)
    fails += not good


def req(method, path, headers, body=None):
    c = http.client.HTTPSConnection("127.0.0.1", web, context=ctx, timeout=90)
    c.request(method, path, body, headers)
    r = c.getresponse()
    d = r.read().decode("utf-8", "replace")
    c.close()
    return r.status, d, r.getheader("Set-Cookie") or ""


class WS:
    def __init__(self, proto):
        raw = socket.create_connection(("127.0.0.1", relay), timeout=30)
        self.s = ctx.wrap_socket(raw)
        self.tls = f"{self.s.version()} {self.s.cipher()[0]}"
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET /ws HTTP/1.1\r\nHost: 127.0.0.1:{relay}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                        f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Protocol: {proto}\r\n"
                        f"Origin: https://127.0.0.1:{web}\r\n\r\n").encode())
        head = b""
        while b"\r\n\r\n" not in head:
            b = self.s.recv(1)
            if not b:
                break
            head += b
        self.status = head.split(b"\r\n")[0].decode()
        self.buf = b""

    def send(self, data, text=False):
        if isinstance(data, str):
            data, text = data.encode(), True
        m = os.urandom(4)
        n = len(data)
        h = bytes([0x81 if text else 0x82]) + (bytes([0x80 | n]) if n < 126 else bytes([0x80 | 126]) + struct.pack(">H", n))
        self.s.sendall(h + m + bytes(b ^ m[i % 4] for i, b in enumerate(data)))

    def _need(self, n):
        while len(self.buf) < n:
            b = self.s.recv(65536)
            if not b:
                raise EOFError
            self.buf += b

    def recv(self):
        self._need(2)
        op, n = self.buf[0] & 15, self.buf[1] & 127
        at = 2
        if n == 126:
            self._need(4)
            n, at = struct.unpack(">H", self.buf[2:4])[0], 4
        elif n == 127:
            self._need(10)
            n, at = struct.unpack(">Q", self.buf[2:10])[0], 10
        self._need(at + n)
        d, self.buf = self.buf[at:at + n], self.buf[at + n:]
        if op == 9:
            return self.recv()
        if op == 8:
            raise EOFError
        return d.decode() if op == 1 else d


st, d, ck = req("GET", "/login.html", {})
cookie = ck.split(";")[0]
st, d, ck = req("POST", "/data/login", {"Cookie": cookie, "Content-Type": "application/x-www-form-urlencoded"}, f"user={user}&password={password}")
cookie = (ck or cookie).split(";")[0]
st1, st2 = re.search(r"ST1=(\w+)", d).group(1), re.search(r"ST2=(\w+)", d).group(1)
hd = {"Cookie": cookie, "ST2": st2}
try:
    st, d, _ = req("GET", f"/viewer.jnlp(127.0.0.1@0@probe@{int(time.time() * 1000)}@ST1={st1})", hd)
    a = dict(re.findall(r"<argument>\s*(\w+)=([^<]*)</argument>", d))
    say(st == 200 and "user" in a and "passwd" in a, f"viewer.jnlp gives the console tokens ({st})")
    w = WS("idrac6-console.v1")
    say(w.status.startswith("HTTP/1.1 101"), f"relay: WebSocket over {w.tls}: {w.status}")
    w.send(json.dumps({"t": "login", "user": a.get("user", ""), "passwd": a.get("passwd", "")}, separators=(",", ":")))
    texts, video, vm = [], {}, None
    t0 = time.time()
    w.s.settimeout(2)
    asked = False
    while time.time() - t0 < 25:
        try:
            m = w.recv()
        except (socket.timeout, TimeoutError, ssl.SSLError):
            m = None
        except EOFError:
            texts.append("<closed>")
            break
        if isinstance(m, str):
            j = json.loads(m)
            if j.get("t") == "vm":
                vm = (j["user"], j["password"])
            else:
                texts.append(m)
            if j.get("t") == "end":
                break
        elif m:
            video[m[5]] = video.get(m[5], 0) + 1
        if not asked and time.time() - t0 > 4:
            asked = True
            w.send(bytes([8]))
        if vm and len(video) and time.time() - t0 > 8:
            break
    say(any('"t":"hello"' in x for x in texts), f"relay: console session open, texts {texts[:4]}")
    say(bool(video), f"relay: video channel messages by type {({hex(k): v for k, v in video.items()})}")
    say(vm is not None, "relay: virtual media credentials over the console session")
    if vm:
        m = WS("idrac6-media.v1")
        m.send(json.dumps({"t": "login", "user": vm[0], "password": vm[1]}, separators=(",", ":")))
        m.s.settimeout(10)
        got = []
        try:
            for _ in range(3):
                p = m.recv()
                got.append(p if isinstance(p, str) else p[8:10].hex() + ":" + p[10:].hex()[:40])
                if not isinstance(p, str) and p[8:10] == b"\x81\x00":
                    say(p[12] == 0, f"relay: virtual media login status {p[12]}")
                    m.send(b"AVMP" + struct.pack(">IH", 12, 512) + b"\xff\xff")
                    q = m.recv()
                    n = struct.unpack(">H", q[12:14])[0]
                    say(q[8:10] == b"\x82\x00", f"relay: virtual drives (type, status) {[(q[14 + 4 * i], q[15 + 4 * i]) for i in range(n)]}")
                    break
        except Exception as e:  # noqa: BLE001 - reported, not hidden
            say(False, f"relay: virtual media {e!r} {got}")
        m.s.close()
    w.s.close()
finally:
    req("GET", "/data/logout", hd)
sys.exit(fails)
