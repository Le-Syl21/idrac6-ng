#!/bin/bash
# relaytest.sh [STAGE...]: the port of the console relay in every direction, on a machine that packages/emu.sh started
# (NAME) with the image of firmware/build.py. Stages (default all but roundtrip): rights dell page racadm range off
# floppy reboot norelay roundtrip. Every setting changed is restored. Results: work/pkg/test/relayport/results; screenshots
# in work/capture/relayport (git-ignored). The relay ports 5901, 5902, 5903, 5910 are forwarded by qemu/up.sh (89xx).
cd "$(dirname "$0")/.." || exit 1
NAME=${NAME:-idrac6-pkg}; T=work/pkg/test/relayport; mkdir -p $T work/capture/relayport; : > $T/results
STAGES=${*:-rights dell page racadm range off floppy reboot norelay}
fails=0
say() { echo "$*" | tee -a "$T/results"; }
ok() { if [ "$1" = 0 ]; then say "ok   $2"; else say "FAIL $2"; fails=$((fails + 1)); fi; }
g() { NAME=$NAME packages/guest.sh -t "${G:-40}" "$1"; }
racadm() { G=90 g "racadm config -g $1 -o $2 ${*:3} > /dev/null 2>&1; echo rc=\$?" | tr -d '\r' | grep -o 'rc=[0-9]*'; }
state() { docker exec "$NAME" curl -sk -m 20 --ciphers DEFAULT:@SECLEVEL=0 https://127.0.0.1:8443/public/relay.json; }
cfg() { docker exec "$NAME" python3 /tmp/relaycfg.py 8443 $(($1 + 3000)) "${@:2}" 2>&1 | tail -n 1; }   # relay port, new port [user pass | -]
tls() { # TLS handshake with the guest's port $1 (through QEMU's forward): "tls" or "closed"
  docker exec "$NAME" python3 -c "
import socket, ssl, sys
c = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT); c.check_hostname = False; c.verify_mode = ssl.CERT_NONE
try:
    s = c.wrap_socket(socket.create_connection(('127.0.0.1', $(($1 + 3000))), timeout=15)); print('tls', s.version())
except Exception as e: print('closed', type(e).__name__)"
}
waitport() { # port configured [seconds]: until relay.json says so
  local i; for i in $(seq "${3:-60}"); do state | grep -q "\"port\":$1,\"configured\":$2}" && return 0; sleep 1; done; return 1
}
cur() { state | sed -n 's/.*"port":\([0-9]*\).*/\1/p'; }
to() { [ "$(cur)" = "$1" ] || cfg "$(cur)" "$1" > /dev/null; waitport "$1" "$1"; }   # the relay set to port $1
listens() { G=20 g "netstat -ltn | grep -c ':$1 '" | tr -d '\r' | grep -qx '[1-9]'; }
banner() { echo "exec 3<>/dev/tcp/127.0.0.1/$1 && timeout 5 head -n 1 <&3" | docker exec -i "$NAME" bash 2>/dev/null | grep -q SSH; }
br() { # STEPS NEW: packages/relayport.mjs; its lines go to the results
  local out
  out=$(timeout 900 docker run --rm --ipc=host --network container:"$NAME" --name "$NAME-browser" --user "$(id -u):$(id -g)" -e HOME=/tmp -e OUT=/out \
    -e STEPS="$1" -e NEW="${2:-5910}" -v "${MODS:-$HOME/.cache/claude-work/tarif-card-test/node_modules}":/node_modules:ro -v "$PWD/packages":/p:ro \
    -v "$PWD/work/capture/relayport":/out mcr.microsoft.com/playwright:v1.49.0 \
    sh -c 'mkdir /tmp/t && cp /p/relayport.mjs /tmp/t/ && echo "{\"type\":\"module\"}" > /tmp/t/package.json && node /tmp/t/relayport.mjs' 2>&1 | grep -E '^(ok|FAIL|relay\.json)')
  echo "$out" | sed 's/^/  browser: /' | tee -a "$T/results"
  echo "$out" | grep -q '^ok' && ! echo "$out" | grep -q '^FAIL'
}
setup() {
  docker cp -q packages/relaycfg.py "$NAME:/tmp/relaycfg.py"; docker cp -q packages/fwd.py "$NAME:/tmp/fwd.py"
  docker exec "$NAME" sh -c 'for p in /proc/[0-9]*; do [ "${p#/proc/}" != $$ ] && grep -q fwd.py $p/cmdline 2>/dev/null && kill ${p#/proc/}; done; exit 0'
  docker exec -d "$NAME" python3 /tmp/fwd.py 5901:8901 5902:8902 5903:8903 5910:8910
}
setup
say "start: $(state)"

for s in $STAGES; do case $s in
rights)
  # the setting needs a web session of a user who may configure the iDRAC
  r=$(cfg 5901 5910 -); [[ $r == *'"error":"rights"'* ]]; ok $? "no session: refused ($r)"
  for c in "UserName -i 3 ro" "Password -i 3 Ro-test-1" "Privilege -i 3 0x00000001" "Enable -i 3 1"; do racadm cfgUserAdmin cfgUserAdmin$c > /dev/null; done
  for i in $(seq 12); do sleep 5; r=$(cfg 5901 5910 ro Ro-test-1); [[ $r == 'no login' ]] || break; done   # the new user is known after a while
  [[ $r == *'"error":"rights"'* ]]; ok $? "read-only user: refused ($r)"
  for c in "Enable -i 3 0" "Privilege -i 3 0x00000000" "UserName -i 3 ''"; do racadm cfgUserAdmin cfgUserAdmin$c > /dev/null; done
  r=$(state); [[ $r == '{"port":5901,"configured":5901}' ]]; ok $? "nothing changed: $r" ;;
dell)
  # the relay itself refuses Dell's ports and a port in use
  for p in 80 443 22 23 5900 514; do r=$(cfg 5901 $p); [[ $r == *'"error":"dell"'* ]]; ok $? "relay refuses Dell's port $p ($r)"; done
  r=$(cfg 5901 5988); [[ $r == *'"error":"busy"'* ]]; ok $? "relay refuses a port in use, 5988 (127.0.0.1, CIM server) ($r)"
  r=$(cfg 5901 0); [[ $r == *'"error":"range"'* ]]; ok $? "relay refuses port 0 ($r)" ;;
page)
  # our page: refuses Dell's ports, sets 5910, the console works there; Dell's pages refuse their ports equal to it
  br ours,show,console 5910; ok $? "our page sets 5910, the console uses it"
  listens 5910 && ! listens 5901; ok $? "the relay listens on 5910, no longer on 5901"
  br dell; ok $? "Dell's pages refuse their ports equal to the relay's" ;;
racadm)
  # RACADM knows nothing of the relay: it accepts a Dell port equal to it; the relay moves, the service is started again
  to 5902; ok $? "relay set to 5902: $(state)"
  say "racadm SSH port 5902: $(racadm cfgRacTuning cfgRacTuneSshPort 5902)"
  waitport 5903 5902 40; ok $? "relay moved to 5903: $(state)"
  for i in $(seq 30); do banner 8902 && break; sleep 2; done; banner 8902; ok $? "sshd listens on 5902 again (started by the relay's hook)"
  br show,console; ok $? "pages say the relay moved; the console works on 5903"
  say "racadm SSH port 22: $(racadm cfgRacTuning cfgRacTuneSshPort 22)"
  waitport 5902 5902 40; ok $? "relay back on 5902: $(state)"
  for i in $(seq 30); do banner 8022 && break; sleep 2; done; banner 8022; ok $? "sshd on 22 again"
  say "racadm Telnet port 5902 (Telnet disabled): $(racadm cfgRacTuning cfgRacTuneTelnetPort 5902)"
  waitport 5903 5902 40; ok $? "relay moved to 5903: $(state)"
  say "racadm Telnet port 23: $(racadm cfgRacTuning cfgRacTuneTelnetPort 23)"
  waitport 5902 5902 40; ok $? "relay back on 5902: $(state)" ;;
range)
  # Dell's IP range filter: Dell's iptables rules, and the relay's own check before TLS when the rules are gone
  to 5902
  r=$(tls 5902); [[ $r == tls* ]]; ok $? "before: TLS on the relay ($r)"
  racadm cfgRacTuning cfgRacTuneIpRangeAddr 10.0.0.0 > /dev/null; racadm cfgRacTuning cfgRacTuneIpRangeMask 255.0.0.0 > /dev/null
  say "range 10.0.0.0/8 on (the client is 192.168.0.2): $(racadm cfgRacTuning cfgRacTuneIpRangeEnable 1)"; sleep 5
  r=$(tls 5902); [[ $r == closed* ]]; ok $? "outside the range: refused ($r)"
  G=20 g 'iptables -F INPUT; ip6tables -F INPUT' > /dev/null
  r=$(tls 5902); [[ $r == closed* ]]; ok $? "Dell's rules removed: still refused by the relay before TLS ($r)"
  r=$(docker exec "$NAME" curl -sk -m 15 --ciphers DEFAULT:@SECLEVEL=0 -o /dev/null -w '%{http_code}' https://127.0.0.1:8443/start.html); say "  (the web server then answers: $r)"
  racadm cfgRacTuning cfgRacTuneIpRangeAddr 192.168.0.0 > /dev/null; racadm cfgRacTuning cfgRacTuneIpRangeMask 255.255.255.0 > /dev/null; sleep 5
  r=$(tls 5902); [[ $r == tls* ]]; ok $? "inside the range 192.168.0.0/24: accepted ($r)"
  racadm cfgRacTuning cfgRacTuneIpRangeEnable 0 > /dev/null
  racadm cfgRacTuning cfgRacTuneIpRangeAddr 192.168.1.1 > /dev/null; racadm cfgRacTuning cfgRacTuneIpRangeMask 255.255.255.0 > /dev/null; sleep 5
  r=$(tls 5902); [[ $r == tls* ]]; ok $? "range off again: accepted ($r)" ;;
off)
  # the virtual console disabled in Dell's settings: every connection refused
  to 5902
  say "console disabled: $(racadm cfgRacTuning cfgRacTuneConRedirEnable 0)"; sleep 3
  r=$(tls 5902); [[ $r == closed* ]]; ok $? "console disabled: refused before TLS ($r)"
  r=$(cfg 5902 5910); [[ $r == closed* ]]; ok $? "the setting too ($r)"
  say "console enabled: $(racadm cfgRacTuning cfgRacTuneConRedirEnable 1)"; sleep 3
  r=$(tls 5902); [[ $r == tls* ]]; ok $? "console enabled: accepted ($r)" ;;
reboot)
  to 5910; ok $? "relay set to 5910: $(state)"
  G=5 g reboot > /dev/null; sleep 60
  waitport 5910 5910 600; ok $? "after a reboot: $(state)"
  setup; br show,console; ok $? "the console works on 5910 after the reboot" ;;
floppy)
  # The media panel's two buttons write Dell's floppy emulation (vmFloppyEmul) as vkvmconfig.html does: floppy, USB
  # storage, floppy again (from the setting first), an image attached each time; the setting as it was at the end.
  fe() { G=30 g 'racadm getconfig -g cfgRacVirtual' | tr -d '\r' | sed -n 's/^cfgVirMediaFloppyEmulation=\([01]\)$/\1/p' | tail -n 1; }
  was=$(fe); say "floppy emulation before: $was"
  va() { G=30 g 'racadm getconfig -g cfgRacVirtual' | tr -d '\r' | sed -n 's/^cfgVirMediaAttached=\([0-9]\)$/\1/p' | tail -n 1; }
  att=$(va); say "virtual media attach mode before: $att"   # 0 detached: the iDRAC offers no drive at all
  [ "$att" = 0 ] && say "virtual media attached: $(racadm cfgRacVirtual cfgVirMediaAttached 1)" && sleep 10
  say "floppy emulation on: $(racadm cfgRacVirtual cfgVirMediaFloppyEmulation 1)"; [ "$(fe)" = 1 ]; ok $? "floppy emulation on (RACADM)"
  setup; br floppy; ok $? "the media panel: floppy, USB storage, floppy, attached each time"
  [ "$(fe)" = 1 ]; ok $? "RACADM reads floppy emulation on again: $(fe)"
  [ -n "$was" ] && [ "$was" != 1 ] && say "restored: $(racadm cfgRacVirtual cfgVirMediaFloppyEmulation "$was")"; say "floppy emulation after: $(fe)"
  [ "$att" = 0 ] && say "attach mode restored: $(racadm cfgRacVirtual cfgVirMediaAttached 0)"; say "virtual media attach mode after: $(va)" ;;
norelay)
  to 5910
  G=15 g true > /dev/null; G=15 g true > /dev/null   # after a boot, the first Enter only opens the serial console
  G=30 g '/etc/sysapps_script/S_7650_idrac6_relay.sh stop; rm -f /tmp/idrac6-relay.json' > /dev/null
  br dellnone; ok $? "relay stopped: Dell's pages work, check their own ports only"
  G=20 g '/etc/sysapps_script/S_7650_idrac6_relay.sh start' > /dev/null
  waitport 5910 5910 60; ok $? "relay started again: $(state)" ;;
roundtrip)
  to 5910
  # Dell's update page writes Dell's firmware; then the emulator boots Dell's root file system, then ours again, with
  # the same flash (U-Boot does not run in the emulator: the switch of partitions is played by changing the images)
  S=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/state"}}{{.Source}}{{end}}{{end}}' "$NAME")
  r=$(state); [[ $r == '{"port":5910,"configured":5910}' ]]; ok $? "before: $r"
  NAME=$NAME bash packages/wayback.sh flash > "$T/wayback.txt" 2>&1; grep -q 'fwProgress>100' "$T/wayback.txt"; ok $? "Dell's update page wrote Dell's firmware ($(grep -o 'fwProgress>[^<]*' "$T/wayback.txt" | tail -n 1))"
  sleep 60; waitport 5910 5910 600; ok $? "after the update's reset (still our root file system here): $(state)"
  docker rm -f "$NAME" > /dev/null; rm -f "$S/sd.img"; packages/emu.sh work/292/img "$S" "$NAME" > /dev/null
  for i in $(seq 200); do docker exec "$NAME" curl -sk -m 5 --ciphers DEFAULT:@SECLEVEL=0 -o /dev/null -w '%{http_code}' https://127.0.0.1:8443/start.html 2>/dev/null | grep -q 200 && break; sleep 3; done
  sleep 60; G=15 g true > /dev/null; G=15 g true > /dev/null
  r=$(G=20 g 'cat /flash/data0/idrac6/relay-port; ls /usr/local/bin/idrac6-relay 2>&1' | tr -d '\r'); say "  Dell's firmware: $r" ; [[ $r == 5910*'No such file'* ]]; ok $? "Dell's firmware runs, leaves our file alone"
  docker rm -f "$NAME" > /dev/null; rm -f "$S/sd.img"; packages/emu.sh work/pkg/fw "$S" "$NAME" > /dev/null
  waitport 5910 5910 900; ok $? "back to ours: $(state)"
  sleep 30; setup; br show,console; ok $? "the console works on 5910 after the round trip" ;;
esac; done

# restore
r=$(state); p=$(echo "$r" | sed -n 's/.*"port":\([0-9]*\).*/\1/p')
if [ -n "$p" ] && [ "$p" != 5901 ]; then r=$(cfg "$p" 5901); waitport 5901 5901; ok $? "restored to 5901 ($r)"; fi
say "end: $(state)"
say "failures: $fails"
exit $fails
