#!/usr/bin/env python3
"""webapi.py: the web side of Dell's data API, for the emulated iDRAC6 only (runs in its container).

Web().post("data?get=..."), .post("data?set=..."): as the pages do. get=False makes a GET."""
import http.client, re, ssl, time

class Web:
    def __init__(self, port=8443, user="root", password="calvin", login=True):
        self.port, self.cookie, self.st2, self.st1 = port, "", "", ""
        self.ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        self.ctx.check_hostname = False; self.ctx.verify_mode = ssl.CERT_NONE
        self.ctx.minimum_version = ssl.TLSVersion.MINIMUM_SUPPORTED
        self.ctx.set_ciphers("ALL:@SECLEVEL=0"); self.ctx.options |= 0x4
        if login: self.login(user, password)
    def req(self, method, path, body=None, headers={}, timeout=90):
        c = http.client.HTTPSConnection("127.0.0.1", self.port, context=self.ctx, timeout=timeout)
        h = {"Content-Type": "application/x-www-form-urlencoded", **headers}
        if self.cookie: h["Cookie"] = self.cookie
        if self.st2: h["ST2"] = self.st2
        c.request(method, path, body, h); r = c.getresponse(); d = r.read()
        if v := r.getheader("Set-Cookie"): self.cookie = v.split(";")[0]
        c.close(); self.r = r
        return r.status, d.decode("utf-8", "replace")
    def login(self, user, password):
        from urllib.parse import urlencode
        self.req("GET", "/login.html")
        st, d = self.req("POST", "/data/login", urlencode({"user": user, "password": password}))
        self.result = d; m = re.search(r"ST1=(\w+),ST2=(\w+)", d)
        if m: self.st1, self.st2 = m.groups()
        return m is not None
    def post(self, path, body="", **k): return self.req("POST", "/" + path, body, **k)
    def get(self, path, **k): return self.req("GET", "/" + path, None, **k)
    def logout(self): return self.req("GET", "/data/logout")
