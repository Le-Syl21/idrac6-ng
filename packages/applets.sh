#!/bin/bash
# applets.sh: in the running guest (new firmware), every name of Dell's BusyBox must be found in the PATH, lead to one
# of the two binaries, and start: NAME --help is asked, true, false, echo, test and [ are run.
cd "$(dirname "$0")/.."; export NAME=${NAME:-idrac6-pkg}
g() { packages/guest.sh -t 60 "$1"; }
g 'mkdir -p /tmp/ap; cd /tmp/ap; echo "for a in \$*; do p=; for d in /sbin /bin /usr/sbin /usr/bin \"\"; do [ -x \"\$d/\$a\" ] && { p=\$d/\$a; break; }; done; t=\$(ls -l \$p | sed \"s/.* -> //\"); case \$a in true|false) \$p; r=rc\$?;; echo) r=\$(\$p x);; test) \$p 1 = 1; r=rc\$?;; \"[\") \$p 1 = 1 ]; r=rc\$?;; \"[[\") \$p 1 = 1 ]]; r=rc\$?;; *) r=\$(\$p --help 2>&1 </dev/null | grep -cE \"Usage:|^No help\");; esac; echo \"\$a \$p \$t \$r\"; done" > a.sh; wc -l a.sh' > /dev/null
g 'rm -f /tmp/ap/l' > /dev/null
xargs -n 14 < packages/busybox.applets | while read -r l; do packages/guest.sh -t 10 "echo '$l' >> /tmp/ap/l" < /dev/null > /dev/null; done
packages/guest.sh -t 600 'sh /tmp/ap/a.sh `cat /tmp/ap/l` > /tmp/ap/o' > /dev/null
g 'cat /tmp/ap/o' | tee work/pkg/applets.txt | awk '
  { n++; c[$3]++ }
  { ok = ($1 ~ /^(true|test|\[|\[\[)$/ && $4 == "rc0") || ($1 == "false" && $4 == "rc1") || ($1 == "echo" && $4 == "x") || $4 ~ /^[1-9]/ }
  !ok { print "NOT OK: " $0; bad++ }
  END { for (t in c) print c[t], t; print n " names, " bad + 0 " not ok" }'
