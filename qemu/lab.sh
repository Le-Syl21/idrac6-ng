#!/bin/bash
# lab.sh LABD: put labd (qemu/labd.c built with the OABI toolchain) in the running guest's /tmp and
# start it. Nothing of Dell's is changed; a restart forgets it.
ser() { docker exec idrac6-emu bash -c '(sleep 0.3; printf "%s\r" "$1"; sleep $0) | timeout 20 socat - unix:/tmp/serial' "$1" "$2"; }
ser 2 'killall labd; cd /tmp; rm -f labd; nc -l -p 18194 </dev/console > /tmp/labd' | tail -1
docker exec -i idrac6-emu timeout 15 socat -u - TCP:127.0.0.1:18194 < "$1"
ser 2 'killall nc; chmod 755 /tmp/labd; /tmp/labd; ls -l /tmp/labd' | tr -d '\r' | tail -2
