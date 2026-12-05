#!/bin/bash
# up.sh: the emulated iDRAC6, running until stopped. State in /state (nor.img, sd.img), console in
# /state/console.log. Its ports, reachable from this container only: 8443, 8022, 8080, 8900 (KVM), 8901 (console relay;
# 8902, 8903 and 8910 for the relay moved to 5902, 5903 or 5910, packages/relaytest.sh).
# restrict=on: the guest reaches nothing outside its own emulated network. Ports 18194 and 18195 are
# for qemu/labd.c (see lab.sh).
# APPEND: more kernel arguments. QEXTRA: more QEMU options. GUESTFWD: more options for the second
# NIC, e.g. guestfwd rules to a test server running in this container's network namespace.
export WPCM450_NOR=/state/nor.img
[ -e /state/nor.img ] || python3 /q/mknor.py /state/nor.img /img/uboot.img
[ -e /state/sd.img ] || /q/mkdisk.sh /img /state/sd.img
while :; do
  rm -f /tmp/serial /tmp/mon
  /build/qemu-system-arm-wpcm450 -M idrac6-bmc -display none -no-reboot -kernel /img/kernel.img \
    -serial unix:/tmp/serial,server=on,wait=off,logfile=/state/console.log,logappend=on -monitor unix:/tmp/mon,server=on,wait=off \
    -append "root=/dev/mmcblk0p2 mem=112M console=ttyS0 ${APPEND:-}" -drive if=sd,format=raw,file=/state/sd.img \
    -nic user,model=npcm7xx-emc,net=10.9.0.0/24,restrict=on \
    -nic user,model=npcm7xx-emc,net=192.168.0.0/24,restrict=on,hostfwd=tcp::8443-192.168.0.120:443,hostfwd=tcp::8022-192.168.0.120:22,hostfwd=tcp::8080-192.168.0.120:80,hostfwd=tcp::18194-192.168.0.120:18194,hostfwd=tcp::18195-192.168.0.120:18195,hostfwd=tcp::8900-192.168.0.120:5900,hostfwd=tcp::8901-192.168.0.120:5901,hostfwd=tcp::8902-192.168.0.120:5902,hostfwd=tcp::8903-192.168.0.120:5903,hostfwd=tcp::8910-192.168.0.120:5910"${GUESTFWD:+,$GUESTFWD}" ${QEXTRA:-}
  sleep 1
done
