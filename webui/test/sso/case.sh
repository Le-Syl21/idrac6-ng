#!/bin/sh
# case.sh CCACHE PRINCIPAL BROWSER ALLOW WANT: one single sign-on case, in the test image, in the emulator's network namespace.
# CCACHE FILE or KCM (SSSD's, started here) or none (no ticket); the password comes in $PW. The iDRAC is reached by its FQDN.
cc=$1 princ=$2; shift 2
echo "127.0.0.1 $FQDN" >> /etc/hosts
if [ "$cc" = KCM ]; then
  mkdir -p /etc/sssd /var/lib/sss/secrets /var/log/sssd /run/sssd
  printf '[sssd]\nservices = kcm\n[kcm]\nsocket_path = /var/run/.heim_org.h5l.kcm-socket\n' > /etc/sssd/sssd.conf; chmod 600 /etc/sssd/sssd.conf
  /usr/libexec/sssd/sssd_kcm --uid 0 --gid 0 --logger=stderr 2>/tmp/kcm.log &
  for i in 1 2 3 4 5 6 7 8 9 10; do [ -S /var/run/.heim_org.h5l.kcm-socket ] && break; sleep 0.5; done
  export KRB5CCNAME=KCM:
fi
[ "$cc" = none ] || printf '%s\n' "$PW" | kinit "$princ" >/dev/null || { echo "FAIL kinit $princ"; exit 1; }
cp /w/webui/test/sso/sso.mjs /tmp/ && cd /tmp && exec node sso.mjs "$cc" "$princ" "$@"
