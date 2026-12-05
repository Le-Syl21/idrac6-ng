#!/usr/bin/env python3
"""webapi_inventory.py ROOTFS DISASSEMBLY > names.json: the get/set names of Dell's web data API.

Server side: names registered in guiDataServer (DataHandler::addAgent calls in the output of
`objdump -dC --no-show-raw-insn`), then map.properties. Page side: FieldMapping fields, and names
in get=/set= requests of usr/local/www. Only names, formats and page names are kept."""
import json, re, struct, sys
from pathlib import Path

root, dis = Path(sys.argv[1]), Path(sys.argv[2])
elf = (root / "usr/local/bin/guiDataServer").read_bytes()
phoff, = struct.unpack_from("<I", elf, 28); phn, = struct.unpack_from("<H", elf, 44)
segs = [s for s in (struct.unpack_from("<8I", elf, phoff + 32 * i) for i in range(phn)) if s[0] == 1]
def off(a):
    for _, o, v, _, fs, *_ in segs:
        if v <= a < v + fs: return o + a - v
def word(a): return struct.unpack_from("<I", elf, off(a))[0]
def cstr(a):
    o = off(a & 0xffffffff)
    if o is None: return None
    b = elf[o:elf.find(b"\0", o)]
    return b.decode() if re.fullmatch(rb"[\w.]+", b) else None
text = dis.read_text()
def functions():
    for m in re.finditer(r"^([0-9a-f]{8}) <(.*)>:\n((?:.+\n)+)", text, re.M): yield m[2], m[3]

names, pending = {}, []
got = None
done = set()
for fn, body in functions():
    m = re.match(r"(OS|IPMI|GUI)DataHandler::\1DataHandler\(", fn)
    if not m or m[1] in done: continue
    done.add(m[1])
    lines = body.splitlines()
    if got is None:                      # sl = literal + address of the add that follows + 8
        for i, l in enumerate(lines):
            a = re.search(r"ldr\tsl, \[pc.*@ ([0-9a-f]+) <", l)
            if a:
                for l2 in lines[i:i + 4]:
                    b = re.match(r" +([0-9a-f]+):\tadd\tsl, pc, sl", l2)
                    if b: got = (word(int(a[1], 16)) + int(b[1], 16) + 8) & 0xffffffff
                break
    cls = last = lit = None; slot = {}; regs = {}
    for l in lines:
        t = l.split("\t", 1)[1] if "\t" in l else ""
        if a := re.match(r"bl\t\w+ <(\w*[aA]gent)::\1\(", t): cls = last = a[1]
        elif a := re.match(r"ldr\tr(\d), \[fp, #-(\d+)\]", t): regs[a[1]] = int(a[2])
        elif a := re.match(r"str\tr(\d), \[fp, #-(\d+)\]", t):
            # A pointer copied to a low slot is used for several names; a scratch one for the next.
            if last and a[1] in regs: slot[int(a[2])] = last
        elif a := re.match(r"ldr\tr\d+, \[pc.*@ ([0-9a-f]+) <", t):
            lit = cstr(got + word(int(a[1], 16))) or lit
        elif "DataHandler::addAgent" in t:
            names.setdefault(lit, {"agent": slot.get(regs.get("2")) if regs.get("2", 999) < 130 else cls})
# Constructed in place: the compiler gives each a scratch slot.
for k, v in {"consolepreview": "ConsPreviewAgent", "addiag": "ADDiagAgent", "pwState": "PowerAgent",
             "iDracReset": "PowerAgent", "getPEF": "PEF_Agent", "setPEF": "PEF_Agent", "setAllPEFalerts": "PEF_Agent",
             "postcode": "IPMIHiwayAgent", "psRedundancyPolicy": "PSAgent", "psRedundancyPolicySet": "PSAgent"}.items():
    assert k in names, k
    names[k]["agent"] = v
names["propertyList"] = {"agent": "(all names)"}
for l in (root / "usr/local/etc/appweb/map.properties").read_text().splitlines():
    f = l.strip().split(",")
    if l.startswith("#") or len(f) < 4: continue
    e = names.setdefault(f[0], {"agent": "DefaultPropertyAgent"})
    e.update(aim=f[1], type=f[2], setpriv=f[3])

www = root / "usr/local/www"; unknown = {}; esp = {}
def strip(t):
    t = re.sub(r"/\*.*?\*/", "", t, flags=re.S); t = re.sub(r"<!--.*?-->", lambda m: m[0] if "function" in m[0] else "", t, flags=re.S)
    return re.sub(r"(?m)(^|\s)//.*$", "", t)
def field_format(page, field):
    f = re.escape(field)
    m = re.search(rf"<select[^>]*\b(?:name|id)\s*=\s*[\"']?{f}\b[^>]*>(.*?)</select>", page, re.S | re.I)
    if m:
        o = re.findall(r"<option[^>]*\bvalue\s*=\s*[\"']?([^\"'\s>]*)", m[1], re.I)
        return "one of " + " ".join(o) if o and not any("<" in x for x in o) else "selected option"
    tags = [t for t in re.findall(r"<(?:input|textarea)\b[^>]*>", page, re.I | re.S)
            if re.search(rf"\b(?:name|id)\s*=\s*[\"']?{f}[\"'\s>]", t, re.I)]
    if not tags: return None
    ty = (re.search(r"\btype\s*=\s*[\"']?(\w+)", tags[0], re.I) or [0, "text"])[1].lower()
    if ty == "checkbox": return "0 or 1"
    if ty == "radio": return "one of " + " ".join(re.findall(r"\bvalue\s*=\s*[\"']?([\w.]+)", " ".join(tags), re.I))
    ml = re.search(r"maxlength\s*=\s*[\"']?(\d+)", tags[0], re.I)
    return (ty if ty in ("password", "hidden") else "text") + (f", at most {ml[1]}" if ml else "")
def add(name, kind, page, fmt=None):
    if "<%" in name or "%>" in name:
        for i in range(1, 6): add(re.sub(r"<%=.*?%>", str(i), name), kind, page, fmt)
        return
    if name not in names: unknown.setdefault(name, set()).add(f"{kind} {page}"); return
    e = names[name]; e.setdefault(kind, set()).add(page)
    if fmt and not e.get("format"): e["format"] = fmt
for p in sorted(www.rglob("*")):
    if p.suffix not in (".html", ".js", ".jsesp", ".esp", ".asp") or "software" in p.parts or "help" in p.parts: continue
    pg = str(p.relative_to(www)); raw = p.read_text("latin-1"); t = strip(raw)
    for v in re.findall(r"aim(?:Write|Get|Set)\w*\(\s*[\"'](\w+)", t): esp.setdefault(v, set()).add(pg)
    sets = bool(re.search(r"formatPostRequestForFields|formatADPost|formatRqFields", t)) and "set=" in t
    for m in re.finditer(r"(Field|Checkbox|Radio)Mapping\s*\(\s*\"([^\"]*)\"\s*(?:,\s*(null|\"[^\"]*\"))?", t):
        data = m[3].strip('"') if m[3] and m[3] != "null" else m[2]
        add(data, "get", pg)
        if sets and (f := field_format(raw, m[2]) if "<%" not in m[2] else "text"): add(data, "set", pg, f)
    for l in t.splitlines():
        for q in re.findall(r"\"(?:[^\"\\]|\\.)*\"|'(?:[^'\\]|\\.)*'", l):
            q = q[1:-1]
            if m := re.search(r"get=([\w,()\[]*)", q):
                for n in re.findall(r"\w+", m[1]): add(n, "get", pg)
            elif re.search(r"refreshData|loadData|autoRefresh|\bdata\s*\+?=|XML\s*=|urlArg|SupCmds|=\s*[\"']", l):
                for n in re.findall(r"\b\w+\b", q):
                    if n in names and re.fullmatch(r"[\w,() ]+,?", q) and ("," in q or names[n]["agent"] == "DiagAgent"): add(n, "get", pg)
            for n in re.findall(r"(?:^|set=|,)\s*(\w+)\s*(?::|\()", q):
                if n in names and n not in ("vfkJobId", "vfkStsUpldErr") and ("(" not in q or "set" in l): add(n, "set", pg)
# Names the pages build at run time (read in the pages, not found by the rules above).
for names_, kind, pg, fmt in (
    ([f"ADUserDomain{i}" for i in range(1, 41)], "get", "adsummary.html", None),
    ([f"ADUserDomain{i}" for i in range(1, 41)], "both", "admgmt.html", "text"),
    ([f"snmp{v}TrapDest{i}Ena" for v in ("", "V6") for i in range(1, 5)], "both", "platTrapDest.html", "0 or 1"),
    ([f"snmp{v}TrapIP{i}" for v in ("", "V6") for i in range(1, 5)], "both", "platTrapDest.html", "IP address"),
    ([f"snmp{v}TrapDest{i}Ena" for v in ("", "V6") for i in range(1, 5)], "both", "lpefdest.html", "0 or 1"),
    ([f"snmp{v}TrapIP{i}" for v in ("", "V6") for i in range(1, 5)], "both", "lpefdest.html", "IP address"),
    ([f"pm_bool_email_alert{i}_enabled" for i in range(1, 5)], "set", "lpefemail.html", "0 or 1"),
    ([f"pm_str_email_alert{i}_{x}" for i in range(1, 5) for x in ("destination", "body")], "set", "lpefemail.html", "text"),
    (["setPEF"], "set", "listpef.html", "setPEF(number,action,alert,...)"), (["setAllPEFalerts"], "set", "listpef.html", "0 or 1"),
    (["getPEF"], "get", "listpef.html", None), (["consolepreview"], "get", "sysSummaryData.html", "consolepreview[auto N] or [manual N]"),
    (["GetInv", "GetInvConfig"], "get", "sysinventory.html", None), (["GetWorkNotes"], "get", "Worknotes.html", None),
    (["PutWorkNotes"], "set", "Worknotes.html", "PutWorkNotes(text)"),
    (["eventLogEntries"], "get", "sel.html", None), (["racLogEntries"], "get", "raclog.html", None),
    (["lcdColor", "lcdText", "lcdBlink"], "get", "lcd.html", None),
    (["remoteFileshrDisconnectStatus"], "get", "remotefileshr.html", None),
    (["vmStart"], "get", "vkvm.html", "vmStart(address,format,title,...)"), (["captureFile"], "get", "lastboot.html", "captureFile(file,...)"),
    (["powergraphdata"], "get", "powerGraph.html", "powergraphdata(1)"), (["propertyList"], "get", "debug.html", None),
    (["user"], "set", "useredit.html", "POST /chuser user=(id,enabled,name,privileges,password,lanPriv,serialPriv,sol)"),
    (["addiag"], "set", "adtest.html", "addiag(user,password,0|1|2)"), (["killSession"], "set", "ssninfo.html", "killSession(id)"),
    (["sendmail"], "set", "lpefemail.html", "sendmail(address,subject,message)"), (["sendSNMPtrap"], "set", "lpefdest.html", "sendSNMPtrap(destination)"),
    (["serverCSR"], "set", "get_gencsr.html", "serverCSR(cn,o,ou,l,s,cc,email,...)"), (["pwState"], "set", "powercontrol.html", "number"),
    (["fwUpdate", "fwRollback"], "set", "fwupdate.html", "0 or 1"), (["fwUpdateState"], "set", "fwupdate.html", "0 to 6"),
    (["clearSEL"], "set", "sel.html", "1"), (["clearRACLog"], "set", "raclog.html", "1"), (["clearASR"], "set", "lastcrash.html", "0"),
    (["iDracReset"], "set", "sysSummary.jsesp", "1"), (["vfkSDInitialize"], "set", "vflash.html", "1"), (["vfkSDEnable"], "set", "vflash.html", "0 or 1"),
    (["LDAPEnableMode"], "set", "admgmt.html", "1, 2 or 3"),
):
    for n in names_:
        for k in (("get", "set") if kind == "both" else (kind,)): add(n, k, pg, None)
        if fmt: names[n]["format"] = fmt
json.dump({"names": {k: {a: sorted(b) if isinstance(b, set) else b for a, b in v.items()} for k, v in sorted(names.items(), key=lambda x: x[0].lower())},
           "unknown": {k: sorted(v) for k, v in sorted(unknown.items())}, "esp": {k: sorted(v) for k, v in sorted(esp.items())}}, sys.stdout, indent=1)
