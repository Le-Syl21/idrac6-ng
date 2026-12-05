#!/bin/bash
# abi.sh: compare every rebuilt library with Dell's.
cd "$(dirname "$0")/.."; e=0; D=work/292/rootfs; O=work/pkg/out
while read -r old new; do
  echo "=== $old"; python3 packages/abi.py $D $D/lib/$old $O/$new || e=1
done <<L
libcrypto.so.1.0.0 ossl102/libcrypto.so.1.0.0
libssl.so.1.0.0 ossl102/libssl.so.1.0.0
libz.so.1.2.3 zlib/libz.so.1
libxml2.so.2.9.0 libxml2/libxml2.so.2
libpng12.so.0.20.0 libpng/libpng12.so.0
libcurl.so.4.0.0 curl/libcurl.so.4
libnetsnmp.so.15.1.0 netsnmp/libnetsnmp.so.15
libnetsnmpagent.so.15.1.0 netsnmp/libnetsnmpagent.so.15
libnetsnmphelpers.so.15.1.0 netsnmp/libnetsnmphelpers.so.15
L
exit $e
