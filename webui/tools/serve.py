#!/usr/bin/env python3
"""serve.py [--port N] [--langpack DIR] [--fixtures FILE | --proxy PORT [--writes]]: the web pages on 127.0.0.1, for development.

--fixtures  answers from a JSON file (default ../fixtures/demo.json); login demo/demo. Writes change the answers in memory.
--langpack  output of langpack/import.py (default work/langpack), served as langpack/. Without it: English and French.
--proxy     forwards to https://127.0.0.1:PORT, the emulated iDRAC, so it only makes sense inside its
            container. Reads only: login, get, logout and the two log exports. Nothing else is sent,
            whatever the page asks: this server repeats the rules of site/js/api.js.
--writes    with --proxy: also the sets of the pages that can be changed (names of SETTABLE)."""
import argparse, http.client, json, re, secrets, ssl, struct, sys, threading, time, zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlsplit

HERE = Path(__file__).resolve().parent
SITE = HERE.parent / "site"
LANGPACK = HERE.parent.parent / "work" / "langpack"
CONSOLE = HERE.parent.parent / "console" / "web"
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".svg": "image/svg+xml", ".json": "application/json", ".gz": "application/gzip", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json"}
CSP = ("default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob:; connect-src 'self' ws://*:* wss://*:*; worker-src 'self'; "
       "form-action 'none'; base-uri 'none'; frame-ancestors 'none'")
CSP_CONSOLE = ("default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob:; "
               "connect-src 'self'; worker-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'")
CSV = {"eventLogEntriesCSV", "racLogEntriesCSV"}
GET = re.compile(r"get=(?:\w+(?:\([\w.:]*\)|\[(?:auto|manual) \d+\])?)(?:,\w+(?:\([\w.:]*\))?)*\Z")

# The names of site/js/forms.js (a test compares). Off unless the backend says writes.
SETTABLE = set("""fwUpdateState fwUpdate fwRollback remoteFileshrUser remoteFileshrPwd remoteFileshrImage remoteFileshrAction vfkSDEnable vfkSDInitialize vfkPartID vfkPartLabel vfkPartEmu vfkPartSize
 vfkEmptPartCreate vfkPartFormatType vfkPartFormat webEnabled webTimeout sshEnabled sshTimeout telnetEnabled telnetTimeout racadmEnabled snmpEnabled
 snmpCommunityServices asrEnabled scEnabled romDisabled racadmDisabled websslEncryption webHTTPPort webHTTPSPort sshPort telnetPort
 racSerialEnabled racTimeout racRedirectEna racBaud racEscKey racHistBuf racLoginCmd ipmiConMode ipmiBaud ipmiFlow ipmiPrivLevel
 lineEditEnabled deleteControl echoControl handshakingControl newLineSeq inputNewLineSeq serialOverLanEnabled serialOverLanBaud
 serialOverLanPriv serialOverLanAccInt serialOverLanSendThsh OemEventFilteringEnabled remoteSyslogEnabled remoteSyslogSvr1
 remoteSyslogSvr2 remoteSyslogSvr3 remoteSyslogPort ipRangeEnabled ipRangeAddress ipRangeSubnetMask ipBlockingEnabled
 ipBlockingFailCount ipBlockingFailWindow ipBlockingPenaltyTime netMode netEnabled autoNeg netSpeed duplex nicMTU dnsEnabled hostname
 dhcpForDNSDomain dnsDomain v4Enabled v4DHCPEnabled v4IPAddr v4Gateway v4NetMask v4DHCPServers v4DNS1 v4DNS2 v6Enabled v6DHCPEnabled
 v6Addr v6Prefix v6Gateway v6DHCPServers v6DNS1 v6DNS2 ipmiLAN ipmiMinPriv ipmiKey vlan vlanID vlanPriority snmpCommunity
 pm_str_email_server_address kvmEnabled kvmMaxSessions kvmPort kvmEncEnabled localVideo kvmPluginType vmEncEnabled vmFloppyEmul
 vmAttachStatus bootonceEnabled vmBootOnce firstBootDevice pbtEnabled pbThreshWatts IdentifyEnable IdentifyTimeout
 sendSNMPtrap sendmail pwState iDracReset clearSEL clearRACLog clearASR resetEntity killSession PutWorkNotes psRedundancyPolicySet
 scCRLCheck LDAPEnableMode user_sshkey_rmv_idx user_sshkey_rmv vfkPartDetach vfkPartReadOnly vfkPartReadWrite vfkPartAttach vfkPartDelete
 xGLNameSearchEnabled xGLServer xGLServerPort xGLBindDN xGLBindPwd xGLBaseDN xGLUserLogin xGLGroupMem xGLSearchFilter xGLCertValidationEnabled
 xGLGroup1Name xGLGroup2Name xGLGroup3Name xGLGroup4Name xGLGroup5Name xGLGroup1Priv xGLGroup2Priv xGLGroup3Priv xGLGroup4Priv xGLGroup5Priv
 addiag SSOEnabled ADExtendedSchemaEnabled ADTimeOut ADDomainServer ADDomainServer2 ADDomainServer3 ADCertValidationEnabled ad_certificate
 ADDracName ADDracDomain ADGlobalCatalogDomain ADGlobalCatalogDomain2 ADGlobalCatalogDomain3 cfgADDcSRVLookupEnable cfgADDcSRVLookupbyUserdomain
 cfgADDcSRVLookupDomainName cfgADGcSRVLookupEnable cfgADRootDomain""".split()) | {f"ADUserDomain{i}" for i in range(1, 41)} | {
    f"ADGroup{i}{k}" for i in range(1, 6) for k in ("Name", "Domain", "Priv")} | {
    n % i for i in range(1, 5) for n in ("snmpTrapIP%d", "snmpTrapDest%dEna", "snmpV6TrapIP%d", "snmpV6TrapDest%dEna",
    "pm_bool_email_alert%d_enabled", "pm_str_email_alert%d_destination", "pm_str_email_alert%d_body")}
PEF = re.compile(r"setAllPEFalerts:[01],setPEF\(\d{1,3},[0248],[01](?:,\d{1,3},[0248],[01])*\)")
V = r"[\w.~!*'()%-]{0,700}"
SPECIAL = [re.compile(x, re.A) for x in (r"(killSession)\(\d{1,10}\)", r"(sendSNMPtrap)\([1-8]\)", rf"(sendmail)\({V},{V},iDRAC%20Test%20Email%20Message\)",
           r"(PutWorkNotes)\((?:[\w.~!*'-]|%[0-9A-F]{2}){1,450}\)", r"(vfkPart(?:Detach|ReadOnly|ReadWrite|Attach)):\d{1,10},",
           r"(addiag)\((?:[\w.~!*'@+/-]|%[0-9A-F]{2}){1,1600},(?:[\w.~!*'@+/-]|%[0-9A-F]{2}){1,1600},0\)")]
UPLOAD = re.compile(r"/upload/(upload|sshkey_upload)\.esp\?ST1=\w{8,64}", re.A)
FWUPLOAD = re.compile(r"/fwupload/fwupload\.esp\?ST1=\w{8,64}", re.A)
UPLOAD_PARTS = {"upload": {"caller", "pageCode", "pageId", "pageName", "index", "userId", "userCertificate", "userCACertificate", "serverSSLCertificate", "serverADCACertificate", "krbKeytab", "CertType"},
                "sshkey_upload": {"caller", "pageCode", "pageId", "pageName", "index", "userId", *(f"{k}{i}" for i in range(1, 5) for k in ("action", "file_usersshkey", "text_usersshkey"))}}
TE = r"(?:[\w.~!*'()-]|%[0-9A-F]{2})"
TEXTDIAG = re.compile(rf"/textdata\?set=addiag\({TE}{{1,1600}},{TE}{{1,1600}},[12]\)", re.A)
AT = r"(?:[^\s,()@&=:?#+;<>{}|`]|@0[0-9a-f]{2})"
CHUSER = re.compile(rf"user=\(([2-9]|1[0-6]),([01]),({AT}{{1,200}}),(\d{{1,3}}|000000000),({AT}{{0,200}}),(2|3|4|15),(2|3|4|15),([01])\)")
CE = r"(?:[\w.~!*'-]|%[0-9A-F]{2})"
CSR = re.compile(rf"/bindata\?set=serverCSR\({CE}{{1,800}},{CE}{{1,800}},{CE}{{1,800}},{CE}{{1,800}},{CE}{{1,800}},[A-Za-z]{{2}},{CE}{{0,800}}\)", re.A)
def settable(q):
    """The query after set=, as it came."""
    return q == "pbtEnabled:0," or bool(PEF.fullmatch(q)) or any((m := r.fullmatch(q)) and m[1] in SETTABLE for r in SPECIAL) or all(
        (m := re.fullmatch(r"([A-Za-z]\w{0,47}):[\w.~!*'()%-]*", x, re.A)) and m[1] in SETTABLE and m[1] not in ONLY and (m[1] not in EMPTY or x == m[1] + ":") for x in q.split(","))
EMPTY = {"ad_certificate"}
ONLY = {"killSession", "sendSNMPtrap", "sendmail", "PutWorkNotes", "vfkPartDetach", "vfkPartReadOnly", "vfkPartReadWrite", "vfkPartAttach", "addiag"}

class Fixtures:
    """Answers as the iDRAC's: the elements of each name, in order, then the status. Sets change them."""
    writes = True
    def __init__(self, path, idle):
        self.data = json.loads(Path(path).read_text()); self.sessions = {}; self.idle = idle
        self.log = []; self.fault = None; self.plan = {}; self.setfault = None; self.stuck = set()
        self.fw = {"progress": None, "image": None}
    def login(self, body):
        q = parse_qs(body, keep_blank_values=True)
        u, p = q.get("user", [""])[0], q.get("password", [""])[0]
        if u == "full": return self.result(5), None
        if (u, p) not in (("demo", "demo"), ("reader", "reader")): return self.result(1), None
        sid, st2 = secrets.token_hex(16), secrets.token_hex(16)
        self.sessions[sid] = [st2, time.time(), u]
        return self.result(0, f"index.html?ST1={secrets.token_hex(16)},ST2={st2}"), sid
    @staticmethod
    def result(code, url=""):
        return (f'<?xml version="1.0" encoding="UTF-8"?> <root> <status>ok</status> <authResult>{code}</authResult> '
                f'<forwardUrl>{url}</forwardUrl> </root>')
    def rights(self, sid):
        """The privileges of a session, as the real one keeps them: demo's line of the list of users (tests change it); reader,
        Login only, has no line (as a directory user): only index.html tells them."""
        s = self.sessions.get(sid)
        if not s: return 0
        if s[2] == "reader": return 1
        m = re.search(rf"<user><name>{s[2]}</name>.*?<privileges>(\d+)</privileges>", self.data.get("user", ""), re.S)
        return int(m[1]) if m else 0
    def check(self, sid, st2, auto):
        s = self.sessions.get(sid)
        if not s or s[0] != st2 or time.time() - s[1] > self.idle: self.sessions.pop(sid, None); return False
        if not auto: s[1] = time.time()
        return True
    def set(self, q):
        esc = lambda v: v.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        if q.startswith("sendmail("): return "<root><testStatus>1</testStatus><status>ok</status></root>"
        if m := re.fullmatch(r"killSession\((\d+)\)", q):
            self.data["activeSessions"] = re.sub(rf"<session><sessionId>{m[1]}</sessionId>.*?</session>", "", self.data["activeSessions"], flags=re.S); return "<root><status>ok</status></root>"
        if m := re.fullmatch(r"PutWorkNotes\((.*)\)", q):
            note = re.sub(r"@0([0-9a-f]{2})", lambda x: chr(int(x[1], 16)), unquote(m[1])).replace("\\\\", "\\")
            self.data["GetWorkNotes"] = self.data["GetWorkNotes"].replace("</workNoteEntries>", f"<workNoteEntry><wntimestamp>2026-12-04T10:00:00Z</wntimestamp>\n<worknote>{esc(note)}</worknote>\n</workNoteEntry></workNoteEntries>")
            return "<root><status>ok</status></root>"
        if q == "": return "<root><status>ok</status>\n</root>"
        if q.startswith("fwRollback:"): return "<root><firmwareRollBackStatus>1</firmwareRollBackStatus>\n<status>ok</status></root>"
        if q == "fwUpdateState:4": self.fw["progress"] = 0
        if q.startswith("fwUpdate:"): return "<root><firmwareUpdateStatus>1</firmwareUpdateStatus>\n<status>ok</status></root>"   # as a real R710
        if q == "fwUpdateState:2" and self.fw["image"]: self.data["spfwInfo"] = f"<spfwInfo>{self.fw['image'][0]}</spfwInfo>\n<spfwVer>{self.fw['image'][1]}</spfwVer>\n"
        if q.startswith("addiag("):
            # what the emulator answers when the directory service is off
            run = "".join(f"<{n}>{v}</{n}>\n" for n, v in [("DcSRVLookupEnable", "0"), ("GcSRVLookupEnable", "1"), ("adSSOKeytabExists", ""), ("adPingServer", "Passed"), ("adDirServerDNS", "Failed"), ("adDNSLookupDC", ""), ("adDNSLookupGC", ""),
                ("adConnDC1", "Not Run"), ("adConnDC4", ""), ("adConnGC4", ""), ("adConnGC1SSL", "Not Configured"), ("adCertValidation", "Not Applicable"), ("adUserAuthentication", "Disabled"), ("adDRACDevObjExists", "Not Run"),
                ("adTestLog", "10:00:00  Initiating Directory Services Settings Diagnostics:\n10:00:01  filter \\28uid=demo\\29 \\2a\n")])
            return f"<root>{run}<status>ok</status>\n</root>"
        if re.fullmatch(r"sendSNMPtrap\(\d\)", q): return "<root><testStatus>1</testStatus>\n<status>ok</status>\n</root>"
        if re.fullmatch(r"vfkPart\w+:\d+,", q): return "<root><status>ok</status></root>"
        if q in ("clearSEL:1", "clearRACLog:1"):
            n = "eventLogEntries" if q == "clearSEL:1" else "racLogEntries"; self.data[n] = f"<{n}></{n}>"; return "<root><status>ok</status></root>"
        if q.startswith("setAllPEF"):
            g, t = re.fullmatch(r"setAllPEFalerts:(\d),setPEF\((.*)\)", q).groups(); t = t.split(",")
            x = re.sub(r"(<PEFglobal>)\d", r"\g<1>" + g, self.data["getPEF"])
            for n, act, al in zip(*[iter(t)] * 3):
                x = re.sub(rf"(<PEFNumber>{n}</PEFNumber>.*?<PEFAction>)\d+(</PEFAction>\s*<PEFAlert>)\d", rf"\g<1>{act}\g<2>{al}", x, flags=re.S)
            self.data["getPEF"] = x
        else:
            for n, v in (p.split(":", 1) for p in q.split(",") if p):
                el = f"<{n}>{esc(re.sub(r'\\(.)', r'\1', unquote(v)))}</{n}>\n"
                if n in self.stuck or n == "ad_certificate": continue   # the real one ignores it too
                if n == "psRedundancyPolicySet": self.data["psRedundancyPolicy"] = re.sub(r"(<redundancyPolicy>)\d+", rf"\g<1>{v}", self.data["psRedundancyPolicy"]); continue
                self.data[n] = el
                if n.startswith("pb"): self.data["budgetpowerdata"] = re.sub(f"<{n}>[^<]*</{n}>\n?", lambda m: el, self.data["budgetpowerdata"])
        return "<root><status>ok</status></root>"
    def get(self, names):
        names = [n for i, n in enumerate(names) if n != "user" or i == 0]   # as the real one
        if "fwProgress" in names and self.fw["progress"] is not None:   # the writing: 50 % a reading, then done
            self.fw["progress"] = min(100, self.fw["progress"] + 50); done = self.fw["progress"] == 100
            self.data["fwProgress"] = f"<fwProgress>{self.fw['progress']}</fwProgress>\n"; self.data["firmwareIntStatus"] = f"<firmwareIntStatus>{7 if done else 6}</firmwareIntStatus>\n"
            if done: self.fw["progress"] = None; self.data["fwUpdateState"] = "<fwUpdateState>0</fwUpdateState>\n"   # it restarts
        planned = {n: (p.pop(0) if len(p) > 1 else p[0]) for n in names if (p := self.plan.get(n))}
        if planned: return "<root>" + "".join(planned.get(n, self.data.get(n, "")) for n in names) + "<status>ok</status>\n</root>\n"
        out = "".join(self.data.get(re.sub(r"\[\w+ \d+\]", "", n), self.data.get(re.sub(r"[(\[].*", "", n), "")) for n in names)
        return f"<root>{out}<status>ok</status>\n</root>\n"

CANS = ["LOGIN", "CFG_IDRAC", "CFG_USER", "CLEAR_LOGS", "EXE_CMDS", "VKVM", "VMEDIA", "TEST_ALERT", "EXE_DIAGS"]
def dell_index(rights):
    """The lines of Dell's index.html that tell the privileges, as its ESP writes them: all false, then the granted ones."""
    return ("<html><head><script type=\"text/javascript\">\n" + "".join(f"\tvar CAN_{k:<14}= false;\n" for k in CANS) +
            "".join(f"\t CAN_{k:<11}= true; \n" if rights & (1 << i) else "\t \n" for i, k in enumerate(CANS)) + "</script></head></html>\n")

def picture(w=320, h=200):
    def chunk(t, b): return struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b))
    rows = b"".join(b"\0" + bytes(40 + (x ^ y) % 60 for x in range(w)) for y in range(h))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")

class Proxy:
    """One request at a time to the emulator. Its TLS needs the old settings."""
    writes = False
    def __init__(self, port):
        self.port, self.lock = port, threading.Lock()
        c = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT); c.check_hostname = False; c.verify_mode = ssl.CERT_NONE
        c.minimum_version = ssl.TLSVersion.MINIMUM_SUPPORTED; c.set_ciphers("ALL:@SECLEVEL=0"); c.options |= 0x4
        self.ctx = c
    def req(self, method, path, body, headers):
        with self.lock:
            c = http.client.HTTPSConnection("127.0.0.1", self.port, context=self.ctx, timeout=90)
            try:
                c.request(method, path.replace(" ", "%20"), body, headers); r = c.getresponse()
                return r.status, r.getheader("Set-Cookie"), r.getheader("Content-Type"), r.read()
            finally: c.close()

class H(BaseHTTPRequestHandler):
    may_write = True   # realproxy.py: never
    protocol_version = "HTTP/1.1"; server_version = "dev"; sys_version = ""
    def log_message(self, *a): pass
    def send(self, code, data=b"", ctype="text/plain", extra=(), csp=CSP):
        if isinstance(data, str): data = data.encode()
        self.send_response(code)
        for k, v in (("Content-Type", ctype), ("Content-Length", str(len(data))), ("Content-Security-Policy", csp),
                     ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer"), ("Cache-Control", "no-store"), *extra):
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD": self.wfile.write(data)
    def local(self):
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0]
        origin = self.headers.get("Origin")
        return host in ("127.0.0.1", "localhost") and (not origin or urlsplit(origin).hostname == host)
    def cookie(self): return (re.search(r"sid=(\w+)", self.headers.get("Cookie") or "") or [0, ""])[1]
    def do_GET(self):
        if not self.local(): return self.send(403)
        u = urlsplit(self.path); path = unquote(u.path)
        if path == "/data/logout": return self.backend("GET", "/data/logout", None)
        if path == "/csvdata" and (m := re.fullmatch(r"get=(\w+)", u.query)) and m[1] in CSV:
            return self.backend("GET", self.path, None)
        if re.fullmatch(r"/viewer\.jnlp\([\w.:-]{1,64}@0@\w{1,32}@\d{13}@ST1=\w{8,64}\)", path):
            # the start file of the Java console: here only its two one-time tokens, as the console page reads them
            if isinstance(self.server.backend, Proxy): return self.backend("GET", self.path, None)
            if self.cookie() not in self.server.backend.sessions: return self.send(401)
            self.server.seen.append(("GET", path, False))
            return self.send(200, ('<?xml version="1.0" encoding="UTF-8"?><jnlp><application-desc main-class="x">'
                                   f'<argument>user={secrets.token_hex(8)}</argument><argument>passwd={secrets.token_hex(8)}</argument>'
                                   '</application-desc></jnlp>').encode(), "application/x-java-jnlp-file")
        if u.path == "/bindata" and self.may_write and self.server.backend.writes and CSR.fullmatch(self.path):
            # a certificate signing request: the answer is the file
            if isinstance(self.server.backend, Proxy): return self.backend("GET", self.path, None)
            if self.cookie() not in self.server.backend.sessions: return self.send(401)
            self.server.seen.append(("GET", self.path, False))
            return self.send(200, "-----BEGIN CERTIFICATE REQUEST-----\nMIIBdemo\n-----END CERTIFICATE REQUEST-----\n", "application/octet-stream", [("Content-Disposition", "attachment; filename=csr.txt")])
        if u.path == "/textdata" and self.may_write and self.server.backend.writes and TEXTDIAG.fullmatch(self.path):
            # the report of a directory test, plain text
            if isinstance(self.server.backend, Proxy): return self.backend("GET", self.path, None)
            if self.cookie() not in self.server.backend.sessions: return self.send(401)
            self.server.seen.append(("GET", self.path, False))
            return self.send(200, "Test Results\n\nPing Directory Server    Passed\n", "text/plain")
        if path == "/title.html" and re.fullmatch(r"ST1=\w{8,64}", u.query):
            # Dell's title page: the user of the session (percent-encoded), read after a single sign-on
            if isinstance(self.server.backend, Proxy): return self.backend("GET", self.path, None)
            s = self.server.backend.sessions.get(self.cookie()); self.server.seen.append(("GET", path, False))
            return self.send(200, f'var Username = "{quote(s[2] + "@LAB.TEST" if s and s[2] == "reader" else s[2] if s else "")}";', "text/html")
        if path == "/index.html" and re.fullmatch(r"ST1=\w{8,64}", u.query):
            # Dell's frame page, for the privileges of the session that it writes into its script
            if isinstance(self.server.backend, Proxy): return self.backend("GET", self.path, None)
            self.server.seen.append(("GET", path, False))
            return self.send(200, dell_index(self.server.backend.rights(self.cookie())), "text/html")
        if path == "/public/relay.json" and not isinstance(self.server.backend, Proxy):
            # the file that the console relay writes on the iDRAC: the port it listens on, and the one set
            return self.send(200, json.dumps(self.server.relay), "application/json")
        if path == "/capconsole/scapture0.png" and re.fullmatch(r"\d*", u.query):
            if isinstance(self.server.backend, Proxy): return self.backend("GET", path, None)
            return self.send(200, picture(), "image/png") if self.cookie() in self.server.backend.sessions else self.send(401)
        if path == "/login.html" and isinstance(self.server.backend, Fixtures):   # what Dell's ESP writes, Active Directory on
            doms = "".join(f"    tStr = my_trim( '{d}' );\n" for d in ("example.org", "", "lab.example.org"))
            return self.send(200, f'<script>\n\t\tvar LDAPEnableMode = "2";\n{doms}</script>', "text/html")
        root, csp = SITE, CSP
        if path.startswith("/langpack/"): root, path = self.server.langpack, path[10:]
        if path.startswith("/console/"): root, csp, path = CONSOLE, CSP_CONSOLE, path[8:]
        if path.endswith("/"): path += "index.html"
        f = (root / path.lstrip("/")).resolve()
        if not f.is_relative_to(root.resolve()) or not f.is_file() or f.suffix not in TYPES or (root == self.server.langpack and f.suffix != ".gz"): return self.send(404)
        self.send(200, f.read_bytes(), TYPES[f.suffix], csp=csp)
    do_HEAD = do_GET
    def upload(self, n):
        # the multipart form of an upload page: only the parts of api.js UPLOAD_PARTS, never firmwareUpdate
        ctype = self.headers.get("Content-Type") or ""
        if not (m := re.fullmatch(r"multipart/form-data; boundary=([\w'()+,./:=?-]{1,70})", ctype)) or not 0 < n <= 2 << 20: return self.send(403, "refused: upload")
        raw = self.rfile.read(n); script = re.match(r"/upload/(\w+)\.esp", self.path)[1]
        names = re.findall(rb'\r\nContent-Disposition: form-data; name="([^"]{1,40})"', b"\r\n" + raw)
        allowed = UPLOAD_PARTS[script]
        if not names or any(x.decode() not in allowed for x in names): self.server.refused.append(self.path); return self.send(403, "refused: upload parts")
        b = self.server.backend
        self.server.seen.append(("POST", f"/upload/{script} " + ",".join(x.decode() for x in names), False))
        if isinstance(b, Proxy):
            h = {"Content-Type": ctype}
            for k in ("ST2", "Cookie"):
                if self.headers.get(k): h[k] = self.headers[k]
            try: code, setc, rtype, data = b.req("POST", self.path, raw, h)
            except Exception as e: return self.send(502, type(e).__name__)
            return self.send(code, data, rtype or "text/xml")
        if not b.check(self.cookie(), self.headers.get("ST2") or "", False): return self.send(401, "", "text/xml")
        if b"not a certificate" in raw: return self.send(200, "  <root><statusMessage>errorX509LookupLoadFile</statusMessage>\n<status>ok</status>\n  </root>", "text/xml")
        return self.send(200, "  <root><receivedBytes>100</receivedBytes>\n<status>ok</status>\n  </root>", "text/xml")
    def firmware(self, n):
        # Dell's fwupdate.html: the image as its one part firmwareUpdate; an empty POST before a rollback; the release of the lock
        b = self.server.backend; raw = self.rfile.read(n) if 0 <= n <= 64 << 20 else None
        if self.path == "/fwupload/fwupload.esp": return self.send(302, "", extra=[("Location", "/start.html")])   # no token: as the real one
        if raw is None: return self.send(403, "refused: firmware")
        if not b.check(self.cookie(), self.headers.get("ST2") or "", False): return self.send(401, "", "text/xml")
        self.server.seen.append(("POST", self.path.split("?")[0], False))
        if self.path == "/data/fwCancel": b.fw["image"] = None; b.data["fwUpdateState"] = "<fwUpdateState>0</fwUpdateState>\n"; return self.send(200, "<root><firewareCancelStatus>0</firewareCancelStatus><status>ok</status></root>", "text/xml")
        names = re.findall(rb'\r\nContent-Disposition: form-data; name="([^"]{1,40})"', b"\r\n" + raw)
        if names != [b"firmwareUpdate"]: self.server.refused.append(self.path); return self.send(403, "refused: firmware parts")
        b.fw["image"] = ("0", "") if b"not firmware" in raw else ("1", "2.95 (Build 03)")
        return self.send(200, f"<root><receivedBytes>{n}</receivedBytes>\n<status>ok</status>\n</root>", "text/xml")
    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        if self.local() and self.may_write and isinstance(self.server.backend, Fixtures) and (FWUPLOAD.fullmatch(self.path) or self.path in ("/fwupload/fwupload.esp", "/data/fwCancel")): return self.firmware(n)
        if self.local() and self.may_write and self.server.backend.writes and UPLOAD.fullmatch(self.path): return self.upload(n)
        body = self.rfile.read(n).decode() if 0 <= n <= 4096 else None
        u = urlsplit(self.path); q = unquote(u.query)
        ok = self.local() and body is not None and (
            (u.path == "/data/login" and not u.query) or (u.path == "/data" and not body and GET.fullmatch(q))
            or (self.may_write and self.server.backend.writes and u.path == "/data" and not body and not u.fragment and u.query.startswith("set=") and (settable(u.query[4:]) or u.query == "set="))
            or (self.may_write and self.server.backend.writes and u.path == "/chuser" and not u.query and CHUSER.fullmatch(body)))
        if not ok: self.server.refused.append(self.path); return self.send(403, "refused: reads only")
        self.backend("POST", self.path, body)
    def backend(self, method, path, body):
        b = self.server.backend
        st2, auto = self.headers.get("ST2") or "", self.headers.get("idracAutoRefresh") == "1"
        self.server.seen.append((method, f"/chuser {body}" if path == "/chuser" else path if path.startswith("/data?set=") else unquote(path), auto))
        if isinstance(b, Proxy):
            h = {"Content-Type": "application/x-www-form-urlencoded"}
            for k in ("ST2", "Cookie", "idracAutoRefresh"):
                if self.headers.get(k): h[k] = self.headers[k]
            try: code, setc, ctype, data = b.req(method, path, body, h)
            except Exception as e: return self.send(502, type(e).__name__)
            # The page is served over plain HTTP here, the iDRAC's cookie is Secure.
            extra = [("Set-Cookie", re.sub(r";\s*secure", "", setc, flags=re.I))] if setc else []
            return self.send(code, data, ctype or "text/xml", extra)
        if path == "/data/login":
            x, sid = b.login(body)
            return self.send(200, x, "text/xml", [("Set-Cookie", f"sid={sid}; Path=/; HttpOnly; SameSite=Strict")] if sid else [])
        sid = self.cookie()
        if path == "/data/logout": b.sessions.pop(sid, None); return self.send(200, "", "text/html")
        if path.startswith("/csvdata"):
            if sid not in b.sessions: return self.send(401)
            return self.send(200, b.data.get(path.split("=")[1], ""), "text/csv", [("Content-Disposition", "attachment; filename=log.csv")])
        if not b.check(sid, st2, auto): return self.send(401, "", "text/xml")
        if path == "/chuser":
            f, b.setfault = b.setfault, None
            if f == "error": return self.send(200, "<root><status>error</status><message>no</message></root>", "text/xml")
            m = CHUSER.fullmatch(body); i, en, name, priv, pw, lan, ser, sol = m.groups()
            name = re.sub(r"@0([0-9a-f]{2})", lambda x: chr(int(x[1], 16)), name).replace("\\\\", "\\")
            priv = str(int(priv)); x = "".join(f"<{k}>{v}</{k}>\n" for k, v in (("name", name.replace("&", "&amp;").replace("<", "&lt;")), ("id", i), ("privileges", priv), ("enabled", en), ("lanPriv", lan), ("serialPriv", ser), ("solEnabled", sol)))
            b.data["user"] = re.sub(rf"<user><name>[^<]*</name>\s*<id>{i}</id>.*?</user>", lambda _: f"<user>{x}</user>", b.data["user"], flags=re.S)
            return self.send(200, '<?xml version="1.0" encoding="UTF-8"?><root><status>ok</status>\n</root>', "text/xml")
        if path.startswith("/data?set="):
            f, b.setfault = b.setfault, None
            if f and f.startswith("slow-"): time.sleep(int(f[5:]) / 1000)
            if f == "error": return self.send(200, "<root><status>error</status><message>&lt;b&gt;no&lt;/b&gt;</message></root>", "text/xml")
            if f == "late": return self.send(200, "<root><lcdText>late answer</lcdText><status>ok</status></root>", "text/xml")
            if f == "lib": return self.send(200, "<root><vfkLibStatus>49</vfkLibStatus><status>ok</status></root>", "text/xml")
            if f == "403": return self.send(403)
            x = b.set(path[10:])
            if f == "500": return self.send(500, "<HTML>error</HTML>", "text/html")
            if f == "drop":   # in the middle of the answer: before it, Chromium sends again by itself
                self.send_response(200); self.send_header("Content-Length", "500"); self.end_headers(); self.wfile.write(b"<root>"); self.close_connection = True; return
            if f == "backbad": b.fault = "500"
            return self.send(200, x, "text/xml")
        q = unquote(urlsplit(path).query)[4:]
        f, b.fault = b.fault, None
        if f and f.startswith("slow-"): time.sleep(int(f[5:]) / 1000)
        if f == "late": return self.send(200, "<root><lcdText>late answer</lcdText><status>ok</status></root>", "text/xml")
        if f == "bad": return self.send(200, "<root><pwState>1</root", "text/xml")
        if f == "500": return self.send(500, "<HTML>error</HTML>", "text/html")
        if q.startswith("consolepreview"): return self.send(200, b.get([]), "text/xml")
        self.send(200, b.get(re.split(r",(?![^(\[]*[)\]])", q)), "text/xml")

def make(port, backend, langpack=LANGPACK):
    s = ThreadingHTTPServer(("127.0.0.1", port), H); s.daemon_threads = True
    s.backend, s.seen, s.refused, s.langpack = backend, [], [], langpack
    s.relay = {"port": 5901, "configured": 5901}
    return s

if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--port", type=int, default=8610)
    a.add_argument("--fixtures", default=str(HERE.parent / "fixtures" / "demo.json")); a.add_argument("--proxy", type=int)
    a.add_argument("--idle", type=int, default=1800); a.add_argument("--langpack", type=Path, default=LANGPACK)
    a.add_argument("--writes", action="store_true")
    o = a.parse_args()
    if o.proxy: Proxy.writes = o.writes
    s = make(o.port, Proxy(o.proxy) if o.proxy else Fixtures(o.fixtures, o.idle), o.langpack)
    if o.proxy is None:   # the tests: read what came, plan a fault
        class T(H):
            def do_POST(self):
                if self.path.startswith("/test/"):
                    cmd = self.path[6:]
                    if cmd == "seen": return self.send(200, json.dumps({"seen": s.seen, "refused": s.refused}))
                    if cmd == "settable": return self.send(200, json.dumps(sorted(SETTABLE)))
                    if cmd.startswith("set-"): s.backend.setfault = cmd[4:]; return self.send(200)
                    if m := re.fullmatch(r"relay-(\d+)-(\d+)", cmd): s.relay = {"port": int(m[1]), "configured": int(m[2])}; return self.send(200)
                    if cmd.startswith("stuck-"): s.backend.stuck = set(filter(None, cmd[6:].split(","))); return self.send(200)
                    if cmd.startswith("data-"): n, v = unquote(cmd[5:]).split("=", 1); s.backend.data[n] = v if v.startswith("<") or not v else f"<{n}>{v}</{n}>\n"; return self.send(200)
                    if cmd == "reset": s.backend.data = json.loads(Path(o.fixtures).read_text()); s.relay = {"port": 5901, "configured": 5901}; return self.send(200)
                    if cmd.startswith("inventory"):   # empty twice then full, never, or as the fixture
                        e = "<HWINVs><HW_inv_Empty>1</HW_inv_Empty>\n</HWINVs><SWINVs><SW_inv_Empty>1</SW_inv_Empty>\n</SWINVs>"; f = s.backend.data["GetInv"]
                        g = lambda v: f"<Config><Cfg_flag>{v}</Cfg_flag>\n</Config>"
                        s.backend.plan = {"inventory-late": {"GetInv": [e, e, f], "GetInvConfig": [g(1)]}, "inventory-wait": {"GetInv": [e, f], "GetInvConfig": [g(0)]}, "inventory-never": {"GetInv": [e], "GetInvConfig": [g(1)]}}.get(cmd, {})
                    elif cmd == "no-card": s.backend.plan = {"vfkListSDInfoDell": ["<vfkListSDInfo>" + "".join(f"<{n}>0</{n}>\n" for n in ("vfkSize", "vfkAvailableSpace", "vfkWriteProtected", "vfkHealth", "vfkSDEnable", "vfkSDCardPresent", "vfkCardSupported", "vfkCardInitStatus")) + "</vfkListSDInfo>"]}
                    elif cmd == "expire": s.backend.sessions.clear()
                    else: s.backend.fault = cmd
                    return self.send(200)
                super().do_POST()
        s.RequestHandlerClass = T
    print(f"http://127.0.0.1:{o.port}/", file=sys.stderr, flush=True)
    s.serve_forever()
