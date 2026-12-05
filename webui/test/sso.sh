#!/bin/sh
# sso.sh NODE_MODULES EMULATOR: single sign-on (Kerberos, browser Negotiate) against an emulated iDRAC set up for it
# (docs/active-directory.md): Chromium and Firefox, ticket in a FILE: or KCM: cache (SSSD), users of SSO_USERS =
# "principal:wanted role or failed:password;..." (the first is used for the cache and browser variants), a browser not allowed
# to send its ticket, no ticket, and Dell's own login page. FQDN: the iDRAC's name for its SPN (default idrac.lab.test).
set -e
here=$(cd "$(dirname "$0")/../.." && pwd); mods=$1; emu=$2
[ -n "$SSO_USERS" ] || { echo "SSO_USERS is needed"; exit 2; }
docker image inspect idrac6-krbclient >/dev/null 2>&1 || docker build -q -t idrac6-krbclient "$here/webui/test/sso" >/dev/null
run() { pw=$1; shift; docker run --rm --network container:$emu --ipc=host -e PW="$pw" -e FQDN="${FQDN:-idrac.lab.test}" \
  -e KRB5_CONFIG=/w/webui/test/sso/krb5.conf -v "$mods":/node_modules:ro -v "$here":/w:ro idrac6-krbclient /w/webui/test/sso/case.sh "$@" 2>&1 | grep -E '^(ok|FAIL)'; }
first=$(echo "$SSO_USERS" | cut -d';' -f1)
echo "$SSO_USERS" | tr ';' '\n' | while IFS=: read -r princ want pw; do
  for br in chromium firefox; do run "$pw" FILE "$princ" $br 1 "$want"; done
done
p=$(echo "$first" | cut -d: -f1); w=$(echo "$first" | cut -d: -f2); pw=$(echo "$first" | cut -d: -f3-)
for br in chromium firefox; do run "$pw" KCM "$p" $br 1 "$w"; run "$pw" FILE "$p" $br 0 failed; done
run "" none - firefox 1 failed
for br in chromium firefox; do run "" none - $br 1 dell; done
