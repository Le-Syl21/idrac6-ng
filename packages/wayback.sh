#!/bin/bash
# wayback.sh [flash]: on the emulator test.sh left running (NAME), the start of the way back to Dell's firmware
# through Dell's update page requests (docs/rollback.md): upload of Dell's firmimg.d6, its check by the iDRAC
# (fwUpdateState 2, versions); then cancel, or with "flash" go on (fwUpdate:1, fwUpdateState:4) and follow fwProgress.
cd "$(dirname "$0")/.." || exit 1
N=${NAME:-idrac6-pkg}
docker cp -q work/292/img/firmimg.d6 "$N:/tmp/dell.d6" || exit 1
docker exec -i "$N" bash -s -- "${1:-}" <<'IN'
C="curl -sk -m 300"; J=$(mktemp); U=https://127.0.0.1:8443
$C -c $J -b $J -o /tmp/l -d 'user=root&password=calvin' $U/data/login
T1=$(sed -n 's/.*ST1=\([0-9a-f]*\).*/\1/p' /tmp/l); T=$(sed -n 's/.*ST2=\([0-9a-f]*\).*/\1/p' /tmp/l)
get() { $C -b $J -H "ST2: $T" -d '' "$U/data?get=$1"; echo; }
set_() { $C -b $J -H "ST2: $T" -d '' "$U/data?set=$1"; echo; }
echo "upload: $($C -b $J -H "ST2: $T" -F "firmwareUpdate=@/tmp/dell.d6;type=application/octet-stream" -o /dev/null -w '%{http_code} %{time_total}s' "$U/fwupload/fwupload.esp?ST1=$T1")"
for i in $(seq 60); do s=$(get fwUpdateState); echo "$s" | grep -q '<fwUpdateState>2<' && break; sleep 5; done
echo "state: $(echo "$s" | grep -o '<fwUpdateState>[0-9]*<')"
get spfwInfo | grep -oE '<(curVer|newVer|spfwVer)[^/]*' | head
if [ "$1" = flash ]; then
  set_ fwUpdate:1; set_ fwUpdateState:4
  for i in $(seq 60); do p=$(get fwProgress | grep -o '<fwProgress>[^<]*'); echo "$p"; case "$p" in *100*) break ;; esac; sleep 10; done
else
  set_ fwUpdateState:0; echo "cancelled: $(get fwUpdateState | grep -o '<fwUpdateState>[0-9]*<')"
fi
$C -b $J -H "ST2: $T" -o /dev/null $U/data/logout; rm -f /tmp/dell.d6
IN
