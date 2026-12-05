#!/bin/bash
# guest.sh [-t SECONDS] COMMAND: run a command in the guest's root shell (serial console), print its output.
T=20; [ "$1" = -t ] && { T=$2; shift 2; }
N=${NAME:-idrac6-pkg}; M=_$RANDOM$RANDOM
printf '%s\n' "$1" | docker exec -i "$N" bash -c '
  M=$1; T=$2; IFS= read -r C
  { sleep 0.3; printf "\r"; sleep 0.5; printf "%s; echo E\"\"ND%s\r" "$C" "$M"; sleep "$T"; } | timeout $((T + 2)) socat -t1 - unix:/tmp/serial > /tmp/g$M & P=$!
  for i in $(seq $((T * 4))); do sleep 0.25; grep -aq "END$M" /tmp/g$M && break; done
  kill $P 2>/dev/null; tr -d "\r\0" < /tmp/g$M; rm -f /tmp/g$M' _ "$M" "$T" |
  sed -n "/; echo E\"\"ND$M/,/^END$M/p" | sed '1d;$d'
