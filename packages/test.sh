#!/bin/bash
# test.sh IMGDIR LABEL: boot a firmware (firmware/build.py's output, or Dell's) in our own QEMU copy from
# factory state, check it, reboot it twice with its state kept, check it again.
# Results: work/pkg/test/LABEL/. test.sh diff OLD NEW: compare two of them.
cd "$(dirname "$0")/.." || exit 1
R=work/pkg/test
export NAME=${NAME:-idrac6-pkg}
if [ "$1" = diff ]; then
  a=$R/$2; b=$R/$3
  for f in ps netstat mounts modules; do echo "== $f"; diff <(sort -u "$a/$f.n") <(sort -u "$b/$f.n"); done
  echo "== console (first boot), numbers removed"
  n() { tr -d '\r' < "$1/console1" | grep -av '^\[iDRAC\|^#\|_[0-9]\{6,\}' | sed -E 's/\[ *[0-9]+\.[0-9]+\]//; s/[0-9]+/N/g' | sort | uniq -c | sort -k2; }
  diff -a <(n "$a" | sed 's/^ *[0-9]* //') <(n "$b" | sed 's/^ *[0-9]* //')
  echo "== results"; diff --suppress-common-lines -y -W 160 "$a/results" "$b/results"
  exit 0
fi
IMG=$1; L=$2; T=$R/$L; S=work/state-pkg/$L
[ -d "$IMG" ] && [ -n "$L" ] || { sed -n 2,5p "$0"; exit 1; }
rm -rf "$T" "$S"; mkdir -p "$T" "$S"; : > "$T/results"
fails=0
say() { echo "$*" | tee -a "$T/results"; }
ok() { if [ "$1" = 0 ]; then say "ok   $2"; else say "FAIL $2"; fails=$((fails + 1)); fi; }
g() { packages/guest.sh -t "${G:-40}" "$1"; }
inc() { docker exec -i "$NAME" bash -s -- "$@"; }
now() { date +%s; }

wait_up() { # both services answer, 600 s at most; prints the times since $1
  local t0=$1 ssh= web= i
  for i in $(seq 300); do
    [ -z "$ssh" ] && echo 'exec 3<>/dev/tcp/127.0.0.1/8022 && timeout 3 head -n 1 <&3 | grep -q SSH' | inc 2>/dev/null && ssh=$(($(now) - t0))
    [ -z "$web" ] && echo 'curl -sk -m 5 --ciphers DEFAULT:@SECLEVEL=0 -o /dev/null -w "%{http_code}" https://127.0.0.1:8443/start.html | grep -q 200' | inc 2>/dev/null && web=$(($(now) - t0))
    [ -n "$ssh" ] && [ -n "$web" ] && break
    sleep 2
  done
  say "time $2: ssh banner ${ssh:-never} s, https ${web:-never} s"
  [ -n "$ssh" ] && [ -n "$web" ]
}

SSHC='/c/ssh -F none -p 8022 -oStrictHostKeyChecking=no -oUserKnownHostsFile=/dev/null -oNumberOfPasswordPrompts=1'
check() { # label
  docker cp -q work/pkg/out/client/. "$NAME:/c/"
  docker exec -i "$NAME" bash -c 'printf "#!/bin/sh\necho calvin\n" > /tmp/askpass; chmod 755 /tmp/askpass'
  # what the server offers
  echo "timeout 60 $SSHC -vv -oBatchMode=yes root@127.0.0.1 true 2>&1 | sed -n '/peer server KEXINIT/,/first_kex_follows/p; s/.*Server host key: //p; s/.*remote software version/software/p'" | inc > "$T/ssh-$1.txt"
  # modern client, its defaults only, password
  # getsysinfo can hang soon after a boot, with Dell's firmware too ("IPMI firmware doesn't run!": there is
  # none in QEMU): three attempts, and the number is reported
  for a in 1 2 3; do
    echo "export SSH_ASKPASS=/tmp/askpass SSH_ASKPASS_REQUIRE=force; time timeout 90 $SSHC -oPubkeyAuthentication=no root@127.0.0.1 racadm getsysinfo" | inc > "$T/racadm-$1.txt" 2>&1
    grep -q 'Firmware Version' "$T/racadm-$1.txt" && break
  done
  grep -q 'Firmware Version' "$T/racadm-$1.txt"; ok $? "$1: ssh login with a current client (its default algorithms), racadm getsysinfo (attempt $a)"
  echo "export SSH_ASKPASS=/tmp/askpass SSH_ASKPASS_REQUIRE=force; { sleep 3; printf 'version\r'; sleep 4; printf 'racadm getractime\r'; sleep 6; printf 'exit\r'; sleep 3; } | timeout 60 $SSHC -tt -oPubkeyAuthentication=no root@127.0.0.1" | inc > "$T/shell-$1.txt" 2>&1
  grep -q 'admin1->' "$T/shell-$1.txt" && grep -qE '[A-Z][a-z]{2} [A-Z][a-z]{2} +[0-9]+' "$T/shell-$1.txt"; ok $? "$1: interactive smclp shell on a pty"
  echo "printf '#!/bin/sh\necho wrong\n' > /tmp/bad; chmod 755 /tmp/bad; export SSH_ASKPASS=/tmp/bad SSH_ASKPASS_REQUIRE=force; timeout 90 $SSHC -oPubkeyAuthentication=no root@127.0.0.1 racadm getsysinfo" | inc > "$T/bad-$1.txt" 2>&1
  grep -q 'Permission denied' "$T/bad-$1.txt" && ! grep -q 'Firmware' "$T/bad-$1.txt"; ok $? "$1: wrong password refused"
  # web: login, POST get, the viewer.jnlp data service, logout
  inc > "$T/web-$1.txt" 2>&1 <<'IN'
C="curl -sk -m 90 --ciphers DEFAULT:@SECLEVEL=0"; J=$(mktemp); U=https://127.0.0.1:8443
$C -c $J -b $J -d 'user=root&password=calvin' $U/data/login | tee /tmp/login.xml; echo
T1=$(sed -n 's/.*ST1=\([0-9a-f]*\).*/\1/p' /tmp/login.xml); T=$(sed -n 's/.*ST2=\([0-9a-f]*\).*/\1/p' /tmp/login.xml)
$C -c $J -b $J -H "ST2: $T" -d '' "$U/data?get=pwState,sysDesc,hostName,fwVersion,v4IPAddr,ampelState"; echo
$C -b $J -H "ST2: $T" -o /tmp/jnlp -w 'jnlp %{http_code} %{size_download}\n' "$U/viewer.jnlp(127.0.0.1@0@test@1@ST1=$T1)"; grep -c '<jnlp' /tmp/jnlp
for p in software/avctKVM.jar software/AVCT_KVM_VM.cab activeXViewer.esp login.html index.html sclogin.html; do $C -b $J -o /dev/null -w "$p %{http_code}\n" $U/$p; done
$C -b $J -H "ST2: $T" $U/data/logout > /dev/null
echo | timeout 20 openssl s_client -connect 127.0.0.1:8443 -cipher DEFAULT:@SECLEVEL=0 2>/dev/null | grep -E 'Protocol|Cipher is|New,'
IN
  grep -q '<authResult>0' "$T/web-$1.txt"; ok $? "$1: https login"
  grep -q '<fwVersion>' "$T/web-$1.txt"; ok $? "$1: https POST get"
  grep -A1 '^jnlp 200' "$T/web-$1.txt" | grep -qx 1; ok $? "$1: viewer.jnlp data service"
  # appweb's listener (libappweb fix): session cookie "secure", http redirected to https
  inc > "$T/cookie-$1.txt" 2>&1 <<'IN'
J=$(mktemp); curl -sk -m 30 -c $J -D /tmp/h -o /tmp/l -d "user=root&password=calvin" https://127.0.0.1:8443/data/login; tr -d "\r" < /tmp/h | grep -i "^set-cookie"
T=$(sed -n 's/.*ST2=\([0-9a-f]*\).*/\1/p' /tmp/l); curl -sk -m 30 -b $J -H "ST2: $T" -o /dev/null https://127.0.0.1:8443/data/logout
curl -s -m 30 -D - -o /dev/null http://127.0.0.1:8080/ | tr -d "\r" | grep -i "^location"
IN
  grep -qi '^set-cookie:.*; *secure' "$T/cookie-$1.txt" && grep -qi '^location: https://' "$T/cookie-$1.txt"; ok $? "$1: session cookie secure, http redirected to https"
  echo "echo | timeout 20 openssl s_client -connect 127.0.0.1:8443 2>&1 | grep -E 'Protocol|Cipher is|New,|alert|error'" | inc > "$T/tls443-$1.txt" 2>&1
  grep -q 'Cipher is [A-Z]' "$T/tls443-$1.txt" && ! grep -q 'Cipher is (NONE)' "$T/tls443-$1.txt"; ok $? "$1: https with the defaults of OpenSSL 3 (no small DH)"
  # the console page's path: viewer.jnlp tokens, relay on 5901 (8901 here), avct_server, virtual media
  docker cp -q packages/wsprobe.py "$NAME:/tmp/wsprobe.py"
  echo 'timeout 120 python3 /tmp/wsprobe.py 8443 8901' | inc > "$T/relay-$1.txt" 2>&1
  ! grep -q '^FAIL' "$T/relay-$1.txt" && grep -q '^ok   relay: video' "$T/relay-$1.txt"; ok $? "$1: console relay (TLS WebSocket, console session, video, virtual media login)"
  echo 'sleep 3; curl -sk -m 20 -o /dev/null -w "%{http_code}" https://127.0.0.1:8443/start.html' | inc > "$T/after-relay-$1.txt" 2>&1
  grep -q 200 "$T/after-relay-$1.txt"; ok $? "$1: web server still answers after the console session"
  echo 'exec 3<>/dev/tcp/127.0.0.1/8900 && echo open && timeout 10 head -c 8 <&3 | od -c | head -n 2' | inc > "$T/kvm-$1.txt" 2>&1
  grep -q open "$T/kvm-$1.txt"; ok $? "$1: port 5900 (avct_server) accepts"
  G=15 g true > /dev/null; G=15 g true > /dev/null  # the first Enter only opens the console
  G=60
  g 'ps' > "$T/ps-$1"; g 'netstat -ltun' > "$T/netstat-$1"
  g 'for p in $(pidof idrac6-relay); do echo $p $(grep -E "VmSize|VmRSS" /proc/$p/status); done' > "$T/relaymem-$1"
  grep -q ':::443 ' "$T/netstat-$1" && grep -q ':::80 ' "$T/netstat-$1" && grep -q ':::5901 ' "$T/netstat-$1"; ok $? "$1: appweb on [::]:443 and [::]:80 (IPv6 and IPv4), relay on 5901"
  g 'free; cat /proc/meminfo | head -n 4; df -k; cat /proc/sys/kernel/random/entropy_avail; uptime; cat /proc/mtd' > "$T/mem-$1"
  g 'dmesg' > "$T/dmesg-$1"; g 'cat /proc/mounts' > "$T/mounts-$1"; g 'lsmod' > "$T/modules-$1"
  g 'md5sum /etc/ssh/ssh_host_*_key.pub; ls -l /etc/ssh/ /flash/data0/etc' > "$T/hostkeys-$1"
  grep -q 'guiDataServer' "$T/ps-$1" && grep -q avct_server "$T/ps-$1" && grep -q appweb "$T/ps-$1" && grep -q '/sbin/sshd' "$T/ps-$1"; ok $? "$1: guiDataServer, avct_server, appweb, sshd running"
  say "ram $1: $(awk '/^ *Mem:/{print "used " $3 " free " $4 " buffers " $6}' "$T/mem-$1" | head -n 1) kB; $(grep -m1 Cached "$T/mem-$1")"
  say "processes $1: $(grep -c . "$T/ps-$1")"
}

t0=$(now); packages/emu.sh "$IMG" "$S" "$NAME" > /dev/null || exit 1
wait_up "$t0" "factory boot"; ok $? "factory state first boot"
sleep 60; check 1
cp "$S/console.log" "$T/console1"
for n in 2 3; do
  if [ $n = 2 ]; then t0=$(now); G=5 g 'reboot' > /dev/null; sleep 20; else docker restart -t 5 "$NAME" > /dev/null; t0=$(now); fi
  wait_up "$t0" "boot $n"; ok $? "boot $n with kept state ($([ $n = 2 ] && echo reboot command || echo power cut))"
  ok "$([ "$(grep -ac 'Linux version' "$S/console.log")" = $n ]; echo $?)" "the kernel has booted $n times"
  sleep 60; check $n
done
for n in 2 3; do diff -q <(grep -E '^[0-9a-f]{32}' "$T/hostkeys-1") <(grep -E '^[0-9a-f]{32}' "$T/hostkeys-$n") > /dev/null; ok $? "host keys unchanged after boot $n"; done
awk '{$1=$2=$3="";print}' "$T/ps-1" | sed -E 's/ [0-9]+$//; s/^ *//' > "$T/ps.n"
for f in netstat mounts modules; do awk '{print $1,$2,$4}' "$T/$f-1" > "$T/$f.n"; done
grep -aiE 'segfault|panic|oops|Segmentation|undefined symbol|symbol lookup|cannot open shared|version .* not found|not found' "$S/console.log" | sort | uniq -c | sort -rn | head -n 20 > "$T/errors"
say "console error lines: $(awk '{s+=$1}END{print s+0}' "$T/errors")"
say "failures: $fails"
exit $fails
