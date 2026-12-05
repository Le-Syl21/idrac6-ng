#!/bin/bash
# bbout.sh: in the running guest (new firmware, which carries both binaries), compare what Dell's BusyBox and
# ours print for the commands Dell's programs and scripts parse.
cd "$(dirname "$0")/.."; export NAME=${NAME:-idrac6-pkg}
T=$(mktemp -d)
while read -r c; do
  for b in busybox.dell busybox; do packages/guest.sh -t 20 "/bin/$b $c 2>&1" | sed -E 's/busybox\.dell/busybox/g' > "$T/$b"; done
  if cmp -s "$T/busybox.dell" "$T/busybox"; then echo "same  $c"; else echo "DIFF  $c"; diff "$T/busybox.dell" "$T/busybox" | head -n "${N:-8}" | cut -c1-150; fi
done <<'L'
ifconfig
ifconfig bond0
route -n
netstat -rn
netstat -ltn
df -k
df
ip -4 addr
ip -6 addr
ip link
ip route
ip -6 route
free
ps | grep -v busybox | cut -c 7-
ps | cut -c 23- | grep avct
mount
lsmod
ls -l /etc
ls -la /flash/data0
arp -n
ping -c 1 -q 127.0.0.1
ping6 -c 1 ::1
traceroute -n 127.0.0.1
echo -e 'a\tb\\n'
echo -n x
stat /bin/bash
id
uname -a
du -k /etc/ssh
md5sum /bin/bash
sha1sum /bin/bash
od -c /etc/inittab
od -b /etc/inittab
hexdump -C /etc/inittab
pidof appweb
date -u +%Y
cal 1 2020
wc /etc/inittab
tar -tzf /nothing
awk 'BEGIN{printf "%d %s %5.2f\n",3,"x",2.5}'
sed -n 's/.*\(initdef\).*/\1/p' /etc/inittab
sort /etc/inittab
expr 3 + 4
printf '%s-%d\n' a 3
vconfig
logger -s x
nslookup 127.0.0.1
hostname
dmesg | tail -n 3
killall -q nothing
find /etc/init.d -name 'r*'
cut -d: -f1 /etc/passwd
grep -c root /etc/passwd
which racadm
test a == a
readlink /etc/ssh
losetup /dev/loop2
fdisk -l /dev/mmcblk0
zcat /nothing
crontab -l
L
rm -rf "$T"
