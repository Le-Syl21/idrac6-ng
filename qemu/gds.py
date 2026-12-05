#!/usr/bin/env python3
"""gds.py PRIV REQUEST...: talk to guiDataServer directly (through labd's relay, or where it listens).

Request: length (u32 BE, the 4 of "BEEF" included), privileges (u32 BE), "BEEF",
text. Answer: frames of length (u16 BE, the two next bytes included),
last flag (u8), a pad byte, "BEEF", text."""
import socket, struct, sys

class Gds:
    def __init__(self, addr=("127.0.0.1", 18195), timeout=40):
        self.s = socket.create_connection(addr, timeout)
    def recvn(self, n):
        b = b""
        while len(b) < n:
            d = self.s.recv(n - len(b))
            if not d: raise EOFError(f"closed after {b!r}")
            b += d
        return b
    def send(self, text, priv=0x1ff, magic=b"BEEF", length=None):
        t = text if isinstance(text, bytes) else text.encode()
        self.s.sendall(struct.pack(">II", len(t) + 4 if length is None else length, priv) + magic + t)
    def recv(self):
        out, frames = b"", []
        while True:
            n, last, pad, magic = struct.unpack(">HBB4s", self.recvn(8))
            frames.append((n, last, pad))
            if magic != b"BEEF": raise ValueError(f"bad magic {magic!r}")
            out += self.recvn(n - 2)
            if last: self.frames = frames; return out
    def ask(self, text, priv=0x1ff):
        self.send(text, priv); return self.recv()

if __name__ == "__main__":
    g = Gds()
    for r in sys.argv[2:]:
        d = g.ask(r, int(sys.argv[1], 0)); print(r, g.frames); print(d.decode("utf-8", "replace"))
