#!/bin/bash
# boot2.sh: first boot (Dell notices the Enterprise card and restarts), then the real one.
# State in $ST (default /tmp): nor.img, sd.img. SECS: length of the second run.
ST=${ST:-/tmp}; export WPCM450_NOR=$ST/nor.img
[ -e $ST/nor.img ] || python3 /q/mknor.py $ST/nor.img /img/uboot.img
[ -e $ST/sd.img ] || /q/mkdisk.sh /img $ST/sd.img
A=(-append "root=/dev/mmcblk0p2 mem=112M console=ttyS0" -drive if=sd,format=raw,file=$ST/sd.img
   -nic user,model=npcm7xx-emc,net=192.168.0.0/24,hostfwd=tcp:127.0.0.1:7443-192.168.0.120:443,hostfwd=tcp:127.0.0.1:7022-192.168.0.120:22
   -nic user,model=npcm7xx-emc,net=192.168.0.0/24,hostfwd=tcp:127.0.0.1:8443-192.168.0.120:443,hostfwd=tcp:127.0.0.1:8022-192.168.0.120:22,hostfwd=tcp:127.0.0.1:8080-192.168.0.120:80)
echo > $ST/first.log
/q/run.sh ${SECS:-300} "${A[@]}" > $ST/second.log 2>&1 &
sleep $((${SECS:-300} - 70))
for p in 7 8; do
  echo "ssh $p: $(exec 3<>/dev/tcp/127.0.0.1/${p}022 && timeout 12 head -c 22 <&3)"
  curl -sk -m 20 -o /dev/null -w "https $p: %{http_code}\n" --ciphers 'DEFAULT:@SECLEVEL=0' https://127.0.0.1:${p}443/login.html
done 2>&1
wait; echo "##### first"; grep -aE 'AMEA|Restarting|panic' $ST/first.log; echo "##### second"; cat $ST/second.log
