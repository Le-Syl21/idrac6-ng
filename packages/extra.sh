#!/bin/bash
# extra.sh: on the firmware test.sh left running: snmpd by hand, public key login, idle time out, sshd
# restart, session limit. Changes only the emulated machine.
cd "$(dirname "$0")/.."; export NAME=${NAME:-idrac6-pkg}
g() { packages/guest.sh -t "${G:-30}" "$1"; }
SSHC='/c/ssh -F none -p 8022 -oStrictHostKeyChecking=no -oUserKnownHostsFile=/dev/null -oNumberOfPasswordPrompts=1'
inc() { docker exec -i "$NAME" bash -s; }
g true > /dev/null; g true > /dev/null
echo "== snmp"
echo 'G=192.168.0.120; N=$(printf "info network\n" | socat -t1 - unix:/tmp/mon | tr -d "\r" | grep -o "#net[0-9]*:.*net=192" | cut -d: -f1); printf "hostfwd_add $N udp::8161-$G:161\n" | socat -t1 - unix:/tmp/mon | tail -n 1 | grep -i invalid' | inc
g 'mkdir -p /tmp/s; snmpd -c /etc/snmp/snmpd.conf udp:161 > /tmp/snmpd.log 2>&1; sleep 3; ps | grep [s]nmpd; grep -i community /etc/snmp/snmpd.conf | head -n 3'
docker cp -q packages/snmpget.py "$NAME:/tmp/"; docker exec "$NAME" python3 /tmp/snmpget.py 127.0.0.1 8161 public
g 'killall snmpd; tail -n 3 /tmp/snmpd.log'
echo "== public key"
docker exec "$NAME" sh -c 'rm -f /tmp/k*; /c/ssh-keygen -q -t ed25519 -N "" -f /tmp/k -C ""'
docker exec "$NAME" sh -c 'rm -f /tmp/r*; ssh-keygen -q -t rsa -b 2048 -N "" -f /tmp/r -C x'
echo "export SSH_ASKPASS=/tmp/askpass SSH_ASKPASS_REQUIRE=force; timeout 90 $SSHC -oPubkeyAuthentication=no root@127.0.0.1 racadm sshpkauth -i 2 -k 1 -t '\"$(docker exec "$NAME" cat /tmp/r.pub)\"' 2>&1 | tail -n 1" | inc
K=$(docker exec "$NAME" cat /tmp/k.pub)
G=40 g "racadm sshpkauth -i 2 -k 1 -t '$K'"; G=40 g "racadm sshpkauth -v -i 2 -k 1; ls -la /flash/data0/home/root /flash/data0/home/root/.ssh; grep -i pubkey /etc/ssh/sshd_config"
# racadm refuses an ed25519 key: place the key as it would
g "mkdir -p /flash/data0/home/root/.ssh; echo '$K' > /flash/data0/home/root/.ssh/authorized_keys; chown -R 1000:500 /flash/data0/home/root/.ssh; chmod 700 /flash/data0/home/root/.ssh; chmod 600 /flash/data0/home/root/.ssh/authorized_keys"
echo "timeout 60 $SSHC -i /tmp/k -oBatchMode=yes root@127.0.0.1 racadm getractime" | inc 2>&1 | tail -n 3
echo "== session limit: third concurrent session"
echo "export SSH_ASKPASS=/tmp/askpass SSH_ASKPASS_REQUIRE=force; for i in 1 2 3; do (sleep 25 | timeout 40 $SSHC -tt -oPubkeyAuthentication=no root@127.0.0.1 > /tmp/s\$i 2>&1) & sleep 4; done; wait; tail -n 3 /tmp/s3" | inc
echo "== idle time out 60 s"
G=40 g 'racadm config -g cfgSessionManagement -o cfgSsnMgtSshIdleTimeout 60; sleep 8; grep Timeout /etc/ssh/sshd_config; ps | grep [s]shd'
echo "export SSH_ASKPASS=/tmp/askpass SSH_ASKPASS_REQUIRE=force; sleep 110 | { s=\$SECONDS; timeout 110 $SSHC -tt -oPubkeyAuthentication=no root@127.0.0.1 2>&1 | tail -n 2; echo \"ended after \$((SECONDS - s)) s\"; }" | inc
G=40 g 'racadm config -g cfgSessionManagement -o cfgSsnMgtSshIdleTimeout 1800; sleep 5; grep Timeout /etc/ssh/sshd_config'
echo "== disable, enable"
G=40 g 'racadm config -g cfgSerial -o cfgSerialSshEnable 0; sleep 6; ps | grep -c [/]sbin/sshd'
G=40 g 'racadm config -g cfgSerial -o cfgSerialSshEnable 1; sleep 8; ps | grep -c [/]sbin/sshd'
echo "== telnet: off in Dell's defaults, on, login, off"
g 'grep pm_bool_telnet /etc/pm.conf; /avct/sbin/aim_config_get_bool pm_bool_telnet_enabled; ps | grep -c [/]sbin/telnetd'
echo 'G=192.168.0.120; N=$(printf "info network\n" | socat -t1 - unix:/tmp/mon | tr -d "\r" | grep -o "#net[0-9]*:.*net=192" | cut -d: -f1); printf "hostfwd_add $N tcp::8023-$G:23\n" | socat -t1 - unix:/tmp/mon | tail -n 1 | grep -i invalid' | inc
G=40 g 'racadm config -g cfgSerial -o cfgSerialTelnetEnable 1; sleep 8; ps | grep -c [/]sbin/telnetd; ls -l /sbin/telnetd /bin/login; netstat -ltn | grep :23'
docker cp -q packages/telnet.py "$NAME:/tmp/"; echo 'python3 /tmp/telnet.py 127.0.0.1 8023 root "$(/tmp/askpass)" "racadm getractime"; python3 /tmp/telnet.py 127.0.0.1 8023 root wrong x' | inc
G=40 g 'racadm config -g cfgSerial -o cfgSerialTelnetEnable 0; sleep 8; ps | grep -c [/]sbin/telnetd'
echo "== public key after a reboot"
g "md5sum /flash/data0/etc/random-seed"
G=5 g reboot > /dev/null; sleep 120
g true > /dev/null; g true > /dev/null; g 'ls -l /flash/data0/etc/random-seed; md5sum /flash/data0/etc/random-seed; ls -ld /flash/data0/*/ /flash/data0/home/root/.ssh'
echo "timeout 60 $SSHC -i /tmp/k -oBatchMode=yes root@127.0.0.1 racadm getractime" | inc 2>&1 | tail -n 2
