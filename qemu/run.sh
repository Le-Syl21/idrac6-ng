#!/bin/bash
# run.sh SECONDS [qemu options]: boot Dell's kernel in the emulated iDRAC6, print the console.
t=$1; shift
timeout $t /build/qemu-system-arm-wpcm450 -M idrac6-bmc -nographic -serial mon:stdio -no-reboot -kernel /img/kernel.img -d unimp,guest_errors -D /tmp/l "$@" < /dev/null 2>&1 | tr -d '\r\0' | cut -c1-160
echo "== unhandled accesses"; sed 's/, value.*//' /tmp/l | sort | uniq -c | sort -rn | head -${LOGN:-14} | cut -c1-140
echo "== invalid"; grep -aE 'Invalid' /tmp/l | sort | uniq -c | sort -rn | head -12
