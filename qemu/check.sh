#!/bin/bash
# check.sh: what the emulated iDRAC6 answers (run on the host; everything happens in its container).
docker exec -i idrac6-emu bash -s <<'IN'
echo "ssh banner: $(exec 3<>/dev/tcp/127.0.0.1/8022 && timeout 15 head -n 1 <&3)"
curl -sk -m 30 --ciphers DEFAULT:@SECLEVEL=0 -o /dev/null -w 'https /start.html: %{http_code}, %{size_download} bytes\n' https://127.0.0.1:8443/start.html
curl -s -m 30 -o /dev/null -w 'http /: %{http_code} -> %{redirect_url}\n' http://127.0.0.1:8080/
J=$(mktemp)
curl -sk -m 60 --ciphers DEFAULT:@SECLEVEL=0 -c $J -b $J -d 'user=root&password=calvin' https://127.0.0.1:8443/data/login | tee /tmp/login.xml; echo
T=$(sed -n 's/.*ST2=\([0-9a-f]*\).*/\1/p' /tmp/login.xml)
curl -sk -m 60 --ciphers DEFAULT:@SECLEVEL=0 -c $J -b $J -H "ST2: $T" -d '' "https://127.0.0.1:8443/data?get=pwState,sysDesc,hostName,fwVersion,v4IPAddr,ampelState"; echo
curl -sk -m 60 --ciphers DEFAULT:@SECLEVEL=0 -b $J -H "ST2: $T" https://127.0.0.1:8443/data/logout >/dev/null
cat > /tmp/askpass <<'A'
#!/bin/sh
echo calvin
A
chmod 755 /tmp/askpass
ssh() { SSH_ASKPASS=/tmp/askpass SSH_ASKPASS_REQUIRE=force timeout 60 /usr/bin/ssh -p 8022 -oStrictHostKeyChecking=no -oUserKnownHostsFile=/dev/null \
  -oHostKeyAlgorithms=+ssh-rsa -oMACs=+hmac-sha1 -oKexAlgorithms=+diffie-hellman-group14-sha1 -oPubkeyAuthentication=no root@127.0.0.1 "$@"; }
ssh racadm getsysinfo
IN
