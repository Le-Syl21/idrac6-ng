#!/usr/bin/env python3
"""snmpget.py HOST PORT COMMUNITY: SNMPv2c get of sysDescr/sysUpTime and a getbulk walk of the Dell tree."""
import socket, sys


def tlv(t, b):
    return bytes([t]) + (bytes([len(b)]) if len(b) < 128 else bytes([0x82, len(b) >> 8, len(b) & 255])) + b


def oid(s):
    n = [int(x) for x in s.split(".")]
    o = bytes([n[0] * 40 + n[1]])
    for v in n[2:]:
        x = [v & 127]
        while v := v >> 7:
            x.insert(0, v & 127 | 128)
        o += bytes(x)
    return tlv(6, o)


def ask(pdu, o, a=0, b=0):
    i = lambda v: tlv(2, bytes([v]))
    vb = b"".join(tlv(0x30, oid(x) + b"\5\0") for x in o)
    m = tlv(0x30, i(1) + tlv(4, sys.argv[3].encode()) + tlv(pdu, i(7) + i(a) + i(b) + tlv(0x30, vb)))
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.settimeout(15)
    s.sendto(m, (sys.argv[1], int(sys.argv[2])))
    return s.recv(65535)


r = ask(0xA0, ["1.3.6.1.2.1.1.1.0", "1.3.6.1.2.1.1.3.0"])
print("get", len(r), bytes(c if 32 <= c < 127 else 46 for c in r).decode())
r = ask(0xA5, ["1.3.6.1.4.1.674"], 0, 10)
print("getbulk", len(r), bytes(c if 32 <= c < 127 else 46 for c in r).decode()[-400:])
