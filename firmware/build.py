#!/usr/bin/env python3
"""build.py [--only-removal] [--no-LIB ...] [--overlay DIR ...] DELL_FIRMIMG OUTDIR

From the user's own firmimg.d6 (Dell iDRAC6 Monolithic 2.92) and the programs built by packages/ (work/pkg/out),
write in OUTDIR: rootfs.img (cramfs), kernel.img, uboot.img (Dell's, unchanged), firmimg.d6 and sizes.txt,
and the same firmimg.d6 as idrac6-ng-X.YY.ZZ.d6 (VERSION), the file a release publishes.
Nothing is sent to any machine. The same inputs give the same bytes.

--only-removal   Java and ActiveX out, nothing else (the control for the tests)
--no-NAME        leave out one component: ssh busybox bash openssl zlib xml png curl snmp web relay
--overlay DIR    files to put over the result (uid 0, gid 0; mode 755 if executable, else 644)"""
import hashlib, stat, struct, sys
from pathlib import Path

import cramfs, mkfirmimg

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "work/pkg/out"
# Our firmware's version: 2.95 (Build 02), in the header (major, minor, build) and in /etc/fw_ver as Dell writes it
# ("2.95.02"). Dell's updater (avct/sbin/os, threadFirmwareUpdate) compares only the header's minor number with what
# the board needs: above 79 (downgrade block), above 40 on a system revision II board (else it gives up silently and
# the update hangs at 10 %), and at least 65 with Westmere CPUs (/tmp/minfwver). So the minor stays above Dell's 92.
VERSION = (2, 95, 2)
PART = {"kernel": 8 << 20, "rootfs": 56 << 20}  # U-Boot 1.70, wpcm450_fwupgrade.h

WWW = b"usr/local/www/"
# ActiveX controls, and the pages that do nothing but load Java or ActiveX. The Java jars of software/ stay: thick
# clients such as DomiStyle/docker-idrac6 download them from the iDRAC (3 MB; the 4.6 MB of .cab would not fit).
REMOVE_PLUGINS = [WWW + x for x in (b"software/AVCT_KVM_VM.cab", b"software/rac5scl.cab", b"software/scadplugin.cab", b"viewer.esp", b"activeXViewer.esp", b"rac5vkvm.js", b"winkvm.asp", b"winvkvm.htm")]
# OpenSSH programs nothing in the firmware calls
REMOVE_SSH = [b"bin/ssh-add", b"bin/ssh-agent", b"bin/ssh-keyscan", b"libexec/ssh-keysign", b"libexec/ssh-pkcs11-helper", b"etc/ssh/moduli"]
BB_DELL = [b"linuxrc", b"sbin/init", b"sbin/halt", b"sbin/reboot", b"sbin/poweroff", b"sbin/getty", b"bin/login", b"sbin/telnetd", b"bin/vlock",
           b"sbin/fdisk", b"sbin/arp",  # parsed: fdisk -lu by mountMaser.sh and formatHDimg.sh, arp -n by a Dell program
           # Dell's umount (1.8.2) frees the loop device by default, 1.36 only with -d. fullfw remounts the
           # scratchpad with a plain umount/mount; with all 8 loop devices taken (real hardware), 1.36 left it
           # unmounted and every firmware upload failed (HTTP 500 after ~200 KB).
           b"bin/mount", b"bin/umount"]


class Root:
    def __init__(self, img):
        self.t = cramfs.read(img)

    def remove(self, p):
        if p not in self.t:
            raise SystemExit(f"{p.decode()}: not in this rootfs")
        for k in [k for k in self.t if k == p or k.startswith(p + b"/")]:
            del self.t[k]

    def put(self, p, data, mode=0o755):
        d = p.rpartition(b"/")[0]
        while d and d not in self.t:
            self.t[d] = cramfs.Node(stat.S_IFDIR | 0o755)
            d = d.rpartition(b"/")[0]
        self.t[p] = cramfs.Node(stat.S_IFREG | mode, 0, 0, data)

    def link(self, p, to):
        self.t[p] = cramfs.Node(stat.S_IFLNK | 0o777, 0, 0, to)

    def overlay(self, d):
        for f in sorted(Path(d).rglob("*")):
            if f.is_file() and not f.is_symlink():
                x = f.read_bytes()
                self.put(str(f.relative_to(d)).encode(), x, 0o755 if x[:2] == b"#!" or f.stat().st_mode & 0o100 else 0o644)


def out(name):
    p = OUT / name
    if not p.exists():
        raise SystemExit(f"{p} is missing: run packages/build.sh")
    return p.read_bytes()


def plugins(r):
    for p in REMOVE_PLUGINS:
        r.remove(p)
    r.put(WWW + b"sclogin.html", (HERE / "pages/sclogin.html").read_bytes(), 0o644)


def ssh(r):
    for p in REMOVE_SSH:
        r.remove(p)
    for f, p in (("sshd", "sbin/sshd"), ("sshd-session", "libexec/sshd-session"), ("sshd-auth", "libexec/sshd-auth"), ("ssh-keygen", "bin/ssh-keygen"),
                 ("ssh", "bin/ssh"), ("scp", "bin/scp"), ("sftp", "bin/sftp"), ("sftp-server", "libexec/sftp-server")):
        r.put(p.encode(), out("openssh/" + f))
    r.t[b"libexec"].mode = stat.S_IFDIR | 0o755
    for f in ("etc/ssh/sshd_config", "etc/sysapps_script/sshd.startup"):
        x = (HERE / "overlay" / f).read_bytes()
        r.put(f.encode(), x, 0o755 if x[:2] == b"#!" else 0o644)
    f = "etc/sysapps_script/I_2000_random_seed.sh"
    r.put(f.encode(), (HERE / "overlay" / f).read_bytes(), 0o755)
    # the boot scripts are a list, not a pattern
    n = r.t[b"etc/init.d/preinit.sh"] = r.t[b"etc/init.d/preinit.sh"].copy()
    last = b"source /etc/sysapps_script/I_1210_sysklog_syslogd.sh\n"
    if n.data.count(last) != 1:
        raise SystemExit("preinit.sh is not the one we know")
    n.data = n.data.replace(last, last + b"sh /" + f.encode() + b"\n")


def busybox(r):
    r.t[b"bin/busybox.dell"] = r.t[b"bin/busybox"]
    r.put(b"bin/busybox", out("busybox/busybox"))
    for p in BB_DELL:
        n = r.t[p]
        if not stat.S_ISLNK(n.mode) or not n.data.endswith(b"busybox"):
            raise SystemExit(f"{p.decode()} is not a link to busybox")
        r.link(p, n.data + b".dell")
    have = set((OUT / "busybox/applets").read_text().split())
    for p, n in list(r.t.items()):
        if stat.S_ISLNK(n.mode) and n.data.endswith(b"busybox") and p.rpartition(b"/")[2].decode() not in have:
            r.link(p, n.data + b".dell")


# MprSocket::openServer: load the member (offset 80), branch to IPv4 if it is 0 -> store 1 in it, go on.
IPV6 = (bytes.fromhex("1c301be5" "503093e5" "000053e3" "4200000a"), bytes.fromhex("1c201be5" "0130a0e3" "503082e5" "0000a0e1"))


def listen(r):
    """appweb decides between :: and 0.0.0.0 on a member it never sets, so by luck of the heap: with Dell's
    OpenSSL 1.0.2h it fell on ::, with 1.0.2u on 0.0.0.0. "Listen [::]:port" would set it, but then the HTTPS
    requests are not found to belong to the SSL virtual host: cookies lose "secure". So set it in openServer."""
    done = 0
    for p in [p for p in r.t if p.startswith(b"usr/local/lib/appweb/libappweb.so")]:
        n = r.t[p]
        if stat.S_ISREG(n.mode):
            if n.data.count(IPV6[0]) != 1:
                raise SystemExit("libappweb is not the one we know")
            n = r.t[p] = n.copy()
            n.data = n.data.replace(*IPV6)
            done += 1
    if not done:
        raise SystemExit("no libappweb")


def lib(r, name, src):
    r.put(b"lib/" + name, out(src))


# The console (console/web) runs its decoder in WebAssembly, in a worker, and talks to the relay on its port (5901
# unless set otherwise: any port).
CSP = ("default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob:; connect-src 'self' wss://*:*; "
       "worker-src 'self'; form-action 'none'; base-uri 'none'")


def web(r):
    """Our pages (webui/site) and the language packs (work/langpack) under /public/, the directory that Dell's
    appweb serves without a session. /, i.e. Dell's start.html, leads there instead of login.html; every page
    of Dell's stays where it was."""
    top = HERE.parent
    site, packs = top / "webui/site", top / "work/langpack"
    if not (packs / "index.json.gz").exists():
        raise SystemExit("work/langpack is missing: run langpack/import.py")
    files = {f.relative_to(site).as_posix(): f.read_bytes() for f in sorted(site.rglob("*")) if f.is_file()}
    files.update({"langpack/" + f.relative_to(packs).as_posix(): f.read_bytes() for f in sorted(packs.rglob("*.gz"))})
    # .html goes through the ESP handler; .htm does not. No way to set a header: the policy is in the page.
    i = files.pop("index.html")
    if i.count(b'<meta charset="utf-8">\n') != 1:
        raise SystemExit("webui/site/index.html is not the one we know")
    files["index.htm"] = i.replace(b'<meta charset="utf-8">\n', b'<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="%s">\n' % CSP.encode())
    # the console (console/web) under console/, without its stand-alone page, which is for the replayer
    cons = top / "console/web"
    files.update({"console/" + f.name: f.read_bytes() for f in sorted(cons.iterdir()) if f.is_file() and f.name not in ("index.html", "app.js")})
    # appweb gives no freshness and files of 1970: a browser may keep them for years, so a new name for a new content
    h = hashlib.sha256()
    for f in sorted(files):
        h.update(f.encode() + b"\0" + hashlib.sha256(files[f]).digest())
    base = b"public/" + h.hexdigest()[:8].encode() + b"/"
    for f, d in files.items():
        p = WWW + base + f.encode()
        if p in r.t:
            raise SystemExit(f"{f} is already in public/")
        if len(d) > 200000:
            raise SystemExit(f"{f}: above LimitResponseBody")
        if f.endswith((".js", ".htm")) and b"<%" in d:
            raise SystemExit(f"{f}: ESP would run this")
        r.put(p, d, 0o644)
    for p, old, new in ((WWW + b"start.html", b'location.href = "/login.html"', b'location.href = "/%sindex.htm"' % base),
                        (b"usr/local/lib/appweb/mime.types", b"image/tiff tiff tif\n", b"image/svg+xml svg\nimage/tiff tiff tif\n")):
        text(r, p, [(old, new, 1)])
    launch(r, base)


def text(r, p, changes):
    """Changes in a text file of Dell's: each old text must be there exactly the number of times given."""
    n = r.t[p] = r.t[p].copy()
    for old, new, count in changes:
        if n.data.count(old) != count:
            raise SystemExit(f"{p.decode()} is not the one we know ({old[:40]!r})")
        n.data = n.data.replace(old, new)


def launch(r, base):
    """Dell's pages start the Java console (viewer.jnlp, vmStart) or the ActiveX one: they open our console page
    instead, in a new tab, with the tokens of their session (index.html holds them for its frames). No user name
    is passed: it would have to be written into a script by the server."""
    helper = (b'\tfunction html5Console(media) { return window.open("/%sindex.htm#/console?ST1=" + TOKEN_VALUE1 + "&ST2=" + TOKEN_VALUE'
              b' + (media ? "&media=1" : ""), "_blank"); }\n' % base)
    anchor = b'\tvar TOKEN_VALUE1 = "<%=ranKeyValue1%>"; \n'
    text(r, WWW + b"index.html", [(anchor, anchor + helper + sso(base), 1)])
    for page, jnlp, vm, ax in ((b"vkvm.html", 1, 1, 2), (b"sysSummary.jsesp", 2, 4, 4)):
        text(r, WWW + page, [(b'window.open( "viewer.jnlp(', b'top.html5Console(false, "viewer.jnlp(', jnlp),
                             (b'window.open( "/data?type=jnlp&get=vmStart(', b'top.html5Console(true, "/data?type=jnlp&get=vmStart(', vm),
                             (b"top.activeXWindow = window.open(actURL,", b"top.activeXWindow = top.html5Console(/vmOnly=true/.test(actURL), actURL,", ax)])
    # Dell's pages where a single sign-on ends when it fails: our login page, with the reason (sso_failed). /ssologin.html is
    # the body of the iDRAC's 401 Negotiate, seen only when the browser sends no ticket; login.html?ErrorMsg=Single Sign-On
    # failed is where the iDRAC sends a ticket it refuses.
    script = b'src="functions.jsesp"></script>-->\n<script type="text/javascript">\n'
    go = b'location.replace("/%sindex.htm#/sso-failed");' % base
    text(r, WWW + b"ssologin.html", [(script, script + b"\t" + go + b"\n", 1)])
    text(r, WWW + b"login.html", [(script, script + b"\tif (/[?&]ErrorMsg=Single(%20| )Sign-On/.test(location.search)) " + go + b"\n", 1)])


def sso(base):
    """Single sign-on is the iDRAC's: without a session, / and /index.html answer with a redirect to /ssologin.html, which
    answers 401 Negotiate; once the browser's Kerberos ticket is checked, the iDRAC redirects to /index.html?ST1=..,ST2=..
    with the session's cookie, Dell's frame. That frame, opened at the top and not from Dell's own login page (the way
    to Dell's pages, kept for the firmware update), hands its session to our pages as Dell's console links do."""
    return (b'\tif (top === self && TOKEN_VALUE && TOKEN_VALUE1 && !/\\/login\\.html/.test(document.referrer))'
            b' location.replace("/%sindex.htm#/sso?ST1=" + TOKEN_VALUE1 + "&ST2=" + TOKEN_VALUE);\n' % base)


# functions.js: Dell's pages refuse a port of theirs equal to another (ChkUniquePort); the relay's port is one more,
# read from the file that the relay writes (/public/relay.json, a link to /tmp). Not there (relay stopped): no check.
UNIQUE = [
    (b"gl_portIdx.GLServerPort     = 6;\r\n", b"gl_portIdx.GLServerPort     = 6;\r\n"
     b"gl_portIdx.relayPort        = 7; // idrac6-lab: the port of the console relay (WebSocket)\r\n", 1),
    (b'  gl_port_array[gl_portIdx.remoteSyslogPort]  = getXMLValue(xmlDoc,"remoteSyslogPort");\r\n',
     b'  gl_port_array[gl_portIdx.remoteSyslogPort]  = getXMLValue(xmlDoc,"remoteSyslogPort");\r\n  LoadRelayPort();\r\n', 1),
    (b"function ChkUniquePort()\r\n", b"// idrac6-lab: the port the console relay listens on, from the file it writes; nothing if it cannot be read\r\n"
     b"function LoadRelayPort()\r\n{\r\n  try {\r\n    var r = new XMLHttpRequest();\r\n"
     b'    r.open("GET", "/public/relay.json?" + new Date().getTime(), false);\r\n    r.send(null);\r\n'
     b'    var m = r.status == 200 ? /"port":(\\d+)/.exec(r.responseText) : null;\r\n'
     b"    if (m) gl_port_array[gl_portIdx.relayPort] = m[1];\r\n  } catch (e) {}\r\n}\r\n\r\nfunction ChkUniquePort()\r\n", 1),
]


def relay(r):
    """The console relay (console/relay): WebSocket on 5901, or the port set in our page, for the console page."""
    r.put(b"usr/local/bin/idrac6-relay", out("relay/idrac6-relay"), 0o755)
    r.link(WWW + b"public/relay.json", b"/tmp/idrac6-relay.json")
    text(r, WWW + b"functions.js", UNIQUE)
    f = "etc/sysapps_script/S_7650_idrac6_relay.sh"
    r.put(f.encode(), (HERE / "overlay" / f).read_bytes(), 0o755)
    start = b"/etc/sysapps_script/S_7600_appweb.sh start\n"
    for p in (b"etc/init.d/postinit.sh", b"etc/init.d/postinit_adv.sh"):
        text(r, p, [(start, start + b"/" + f.encode() + b" start\n", 1)])
    # appweb: no ephemeral DH (it uses a 1024-bit group that current clients refuse) nor export, null or weak ciphers
    text(r, b"usr/local/etc/appweb/appweb.conf.template", [(b"\tSSLCipherSuite ${SSL_CIPHER_SUITES}\r\n",
                                                            b"\tSSLCipherSuite !kEDH:!aNULL:!eNULL:!EXP:!LOW:!RC4:!SSLv2:${SSL_CIPHER_SUITES}\r\n", 1)])


COMPONENTS = {
    "web": web,
    "relay": relay,
    "ssh": ssh,
    "busybox": busybox,
    "bash": lambda r: r.put(b"bin/bash", out("bash/bash")),
    "openssl": lambda r: (lib(r, b"libcrypto.so.1.0.0", "ossl102/libcrypto.so.1.0.0"), lib(r, b"libssl.so.1.0.0", "ossl102/libssl.so.1.0.0"), r.put(b"bin/openssl", out("ossl102/openssl")), listen(r)),
    "zlib": lambda r: lib(r, b"libz.so.1.2.3", "zlib/libz.so.1"),
    "xml": lambda r: lib(r, b"libxml2.so.2.9.0", "libxml2/libxml2.so.2"),
    "png": lambda r: lib(r, b"libpng12.so.0.20.0", "libpng/libpng12.so.0"),
    "curl": lambda r: lib(r, b"libcurl.so.4.0.0", "curl/libcurl.so.4"),
    "snmp": lambda r: [lib(r, b"libnetsnmp%s.so.15.1.0" % s, f"netsnmp/libnetsnmp{s.decode()}.so.15") for s in (b"", b"agent", b"helpers")],
}


def main(a):
    skip, over, pos = set(), [], []
    only = False
    while a:
        x = a.pop(0)
        if x == "--overlay":
            over.append(a.pop(0))
        elif x == "--only-removal":
            only = True
        elif x.startswith("--no-") and x[5:] in COMPONENTS:
            skip.add(x[5:])
        elif x.startswith("-"):
            raise SystemExit(__doc__)
        else:
            pos.append(x)
    if len(pos) != 2:
        raise SystemExit(__doc__)
    src, od = Path(pos[0]).read_bytes(), Path(pos[1])
    part = [struct.unpack_from("<II", src, 32 + 12 * i) for i in range(3)]
    kernel, old, uboot = (src[o : o + s] for o, s in part)
    r = Root(old)
    plugins(r)
    if not only:
        for n, f in COMPONENTS.items():
            if n not in skip:
                f(r)
    if not only:
        v = r.t[b"etc/fw_ver"].data.split(b"\n")
        v[0] = b"%d.%02d.%02d" % VERSION
        r.t[b"etc/fw_ver"].data = b"\n".join(v)
    for d in over:
        r.overlay(d)
    new = cramfs.write(r.t)
    back = cramfs.read(new)
    for k, n in r.t.items():
        b = back[k]
        if (b.mode, b.uid, b.gid, b.rdev, b.data) != (n.mode, n.uid, n.gid, n.rdev, n.data):
            raise SystemExit(f"{k.decode()} does not read back")
    fw = mkfirmimg.build(src, kernel, new, None if only else VERSION)
    od.mkdir(parents=True, exist_ok=True)
    for n, d in (("kernel.img", kernel), ("rootfs.img", new), ("uboot.img", uboot), ("firmimg.d6", fw)):
        (od / n).write_bytes(d)
    if not only:   # the same image under a name that says which one it is: the one to publish and to flash
        (od / ("idrac6-ng-%d.%02d.%02d.d6" % VERSION)).write_bytes(fw)
    s = (f"rootfs {len(old)} -> {len(new)} bytes ({len(new) - len(old):+d}); partition {PART['rootfs']}, free {PART['rootfs'] - len(new)}\n"
         f"kernel {len(kernel)} (unchanged), partition {PART['kernel']}\nfirmimg {len(src)} -> {len(fw)}\n"
         f"unpacked {sum(len(n.data) for n in cramfs.read(old).values())} -> {sum(len(n.data) for n in r.t.values())}\n")
    (od / "sizes.txt").write_text(s)
    print(s, end="")
    if len(new) > PART["rootfs"]:
        raise SystemExit("DOES NOT FIT")


main(sys.argv[1:])
