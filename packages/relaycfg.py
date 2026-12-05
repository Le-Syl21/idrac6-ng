"""relaycfg.py WEB_PORT RELAY_PORT NEW_PORT [USER PASSWORD | -]: the port setting of the console relay, as the
configuration page sends it. Logs in to the web server (no login with "-"), opens the relay's WebSocket over TLS with
the session cookie and the protocol idrac6-config.v1, sends {"t":"port","port":NEW_PORT}, prints the answer (or
"closed"), logs out. Python standard library only."""
import base64, http.client, json, os, re, socket, ssl, sys

web, relay, new = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
anon = sys.argv[4:5] == ["-"]
user, password = (sys.argv[4], sys.argv[5]) if len(sys.argv) > 5 else ("root", "calvin")
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE
ctx.options &= ~ssl.OP_NO_TLSv1
ctx.set_ciphers("ALL:@SECLEVEL=0")


def req(method, path, headers, body=None):
    c = http.client.HTTPSConnection("127.0.0.1", web, context=ctx, timeout=90)
    c.request(method, path, body, headers)
    r = c.getresponse()
    d = r.read().decode("utf-8", "replace")
    c.close()
    return d, r.getheader("Set-Cookie") or ""


cookie = st2 = ""
if not anon:
    d, sc = req("POST", "/data/login", {"Content-Type": "application/x-www-form-urlencoded"}, f"user={user}&password={password}")
    cookie = (re.search(r"_appwebSessionId_=\w+", sc) or [""])[0]
    st2 = (re.search(r"ST2=(\w+)", d) or ["", ""])[1]
    if not cookie:
        print("no login")
        sys.exit(1)
answer = "closed"
try:
    s = ctx.wrap_socket(socket.create_connection(("127.0.0.1", relay), timeout=30))
    key = base64.b64encode(os.urandom(16)).decode()
    s.sendall((f"GET /ws HTTP/1.1\r\nHost: 127.0.0.1:{relay}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\n"
               f"Sec-WebSocket-Version: 13\r\nSec-WebSocket-Protocol: idrac6-config.v1\r\nOrigin: https://127.0.0.1:{web}\r\n"
               + (f"Cookie: {cookie}\r\n" if cookie else "") + "\r\n").encode())
    head = b""
    while b"\r\n\r\n" not in head:
        b = s.recv(1)
        if not b:
            break
        head += b
    if b" 101 " in head.split(b"\r\n")[0]:
        data, m = json.dumps({"t": "port", "port": new}).encode(), os.urandom(4)
        s.sendall(bytes([0x81, 0x80 | len(data)]) + m + bytes(b ^ m[i % 4] for i, b in enumerate(data)))
        f = s.recv(2)
        if len(f) == 2 and f[0] == 0x81:
            answer = s.recv(f[1] & 0x7F).decode()
    else:
        answer = head.split(b"\r\n")[0].decode() or "closed"
except OSError as e:
    answer = f"closed ({type(e).__name__})"
print(answer)
if cookie:
    req("GET", "/data/logout", {"Cookie": cookie, "ST2": st2})
