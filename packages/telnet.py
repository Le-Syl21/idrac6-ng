#!/usr/bin/env python3
"""telnet.py HOST PORT USER PASSWORD COMMAND: log in over Telnet, run a command, print what comes back."""
import socket, sys, time
host, port, user, pw, cmd = sys.argv[1:]
s = socket.create_connection((host, int(port)), 20)
s.settimeout(1)
out = b""


def until(want, seconds):
    global out
    end = time.time() + seconds
    while time.time() < end:
        if want and want in out:
            return True
        try:
            d = s.recv(4096)
        except TimeoutError:
            continue
        if not d:
            return False
        i = 0
        while i < len(d):
            if d[i] == 255 and i + 2 < len(d):
                if d[i + 1] in (251, 252):  # WILL, WONT -> DONT
                    s.sendall(bytes([255, 254, d[i + 2]]))
                elif d[i + 1] in (253, 254):  # DO, DONT -> WONT
                    s.sendall(bytes([255, 252, d[i + 2]]))
                i += 3
            else:
                out += d[i:i + 1]
                i += 1
    return False


for want, send, t in ((b"ogin:", user, 40), (b"assword:", pw, 40), (b"->", cmd, 60), (None, "exit", 25)):
    if want and not until(want, t):
        print("no", want.decode(), "in", out[-200:])
        sys.exit(1)
    if want is None:
        until(None, t)
    if want:
        out = b""
    s.sendall(send.encode() + b"\r")
until(None, 3)
print(out.decode(errors="replace").replace("\r", "").replace("\0", "")[-400:])
