# python3 -B realproxy.py: the rules of tools/realproxy.py, with a false iDRAC. No network.
import os, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import realproxy as R
R.PAUSE = 0
sys.stderr = open(os.devnull, "w")
E = {"fwVersion": "2.92", "pwState": "1", "a": "x", "fwUpdateState": "0"}
sent = []
def make(late=False, status=200):
    b = R.Real("none", {"a", "fwVersion", "pwState", "fwUpdateState", "certificate", "clearSEL"}, Path(tempfile.mkdtemp())); prev = [b"<root><fwVersion>2.92</fwVersion>\n<a>old</a>\n<status>ok</status>\n</root>"]
    def wire(m, p, body, h):
        sent.append(p)
        if p == "/data/login": return 200, "sid=1; path=/", "text/xml", b"<root><forwardUrl>index.html?ST1=00000000,ST2=12345678</forwardUrl></root>"
        if p == "/data/logout": return 200, None, "", b""
        d = ("<root>" + "".join(f"<{n}>{E.get(n, '')}</{n}>\n" for n in p[10:].split(",")) + "<status>ok</status>\n</root>").encode()
        prev.append(d); return status, None, "text/xml", prev[-2] if late else d
    b.wire = wire; b.req("POST", "/data/login", "user=u&password=p", {}); return b
g = lambda b, n: b.req("POST", "/data?get=" + n, "", {})
b = make()
assert b.req("POST", "/data/login", "x", {})[0] == 403
assert g(b, "a")[3] == b"<root><a>x</a>\n<status>ok</status>\n</root>" and sent[-2:] == ["/data?get=a", "/data?get=pwState"]
g(b, "a"); assert sent[-1] == "/data?get=fwVersion"
assert b"<pwState>" in g(b, "pwState")[3] and g(b, "fwVersion")[0] == 200 and g(b, "fwUpdateState")[0] == 200
n = len(sent)
for q in ("certificate", "clearSEL", "unknown", "a&set=x"): assert g(b, q)[0] == 403, q
for m, p in (("GET", "/data?get=a"), ("POST", "/data?set=a:1"), ("GET", "/csvdata?get=racLogEntriesCSV"), ("GET", "/x")): assert b.req(m, p, "", {})[0] == 403
assert len(sent) == n
assert g(b, "certificate,a")[0] == 200 and sent[-2] == "/data?get=a"
assert b.req("GET", "/data/logout", None, {})[0] == 200 and g(b, "a")[0] == 403
for k in ({"late": True}, {"status": 500}):
    b = make(**k); g(b, "a"); g(b, "a")
    assert b.stopped, k
    n = len(sent); assert g(b, "a")[0] == 503 and len(sent) == n
    b.req("GET", "/data/logout", None, {}); assert sent[-1] == "/data/logout"
# every set is refused, by the proxy itself and by its server, even if writes were switched on elsewhere
import http.client, threading
SETS = ["/data?set=a:1", "/data?set=telnetEnabled:1", "/data?SET=a:1", "/data?%73et=a:1", "/data?set%3Da:1", "/data?get=a&set=b:1", "/data?get=a,set=b:1", "/data?get=a%26set=b:1",
        "/data?set=", "/data?set=pbtEnabled:0,", "/data?set=setAllPEFalerts:1,setPEF(1,0,1)", "/data/?set=a:1", "/data;x?set=a:1", "//x/data?set=a:1", "/data?get=set(a)", "/data?x=1&set=a:1"]
R.serve.Proxy.writes = True
b = make(); assert not b.writes and not R.H.may_write
n = len(sent)
for p in SETS:
    for m in ("POST", "GET", "PUT"): assert b.req(m, p, "", {})[0] == 403, p
s = R.serve.make(0, b); s.RequestHandlerClass = R.H
threading.Thread(target=s.serve_forever, daemon=True).start()
for p in SETS:
    for body in ("", "set=telnetEnabled:1"):
        c = http.client.HTTPConnection("127.0.0.1", s.server_address[1]); c.request("POST", p, body); assert c.getresponse().status == 403, p; c.close()
c = http.client.HTTPConnection("127.0.0.1", s.server_address[1]); c.request("POST", "/data", "set=telnetEnabled:1"); assert c.getresponse().status == 403
b.writes = True   # the server of realproxy.py still refuses
c = http.client.HTTPConnection("127.0.0.1", s.server_address[1]); c.request("POST", "/data?set=telnetEnabled:1", ""); assert c.getresponse().status == 403
s.shutdown(); assert len(sent) == n, sent[n:]
print("ok")
