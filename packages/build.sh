#!/bin/bash
# build.sh: fetch and build everything, in order, into work/pkg/out (about an hour: the compiler runs in qemu).
set -e
cd "$(dirname "$0")"
docker image inspect idrac6-pkg-tc > /dev/null 2>&1 || docker build -q -t idrac6-pkg-tc - < Dockerfile
./fetch.sh
for s in zlib ossl35 ossl102 openssh busybox bash libxml2 libpng curl netsnmp client; do
  echo "== $s"; ./run.sh $s.sh > ../work/pkg/$s.log 2>&1 || { tail -n 20 ../work/pkg/$s.log; exit 1; }
done
./abi.sh
