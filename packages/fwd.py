"""fwd.py LISTEN:TARGET ...: TCP forwarders on 127.0.0.1, run inside the emulator's container so that a browser
there reaches the relay ports of the guest under their own numbers (5901 -> 8901, QEMU's forward). Standard library."""
import socket, sys, threading
def pipe(a, b):
    try:
        while (d := a.recv(65536)): b.sendall(d)
    except OSError: pass
    for s in (a, b):
        try: s.shutdown(socket.SHUT_RDWR)
        except OSError: pass
def serve(lp, tp):
    l = socket.socket(); l.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); l.bind(("127.0.0.1", lp)); l.listen(8)
    while True:
        c, _ = l.accept()
        try: t = socket.create_connection(("127.0.0.1", tp))
        except OSError: c.close(); continue
        threading.Thread(target=pipe, args=(c, t), daemon=True).start(); threading.Thread(target=pipe, args=(t, c), daemon=True).start()
for x in sys.argv[1:]:
    a, b = map(int, x.split(":")); threading.Thread(target=serve, args=(a, b), daemon=True).start()
threading.Event().wait()
