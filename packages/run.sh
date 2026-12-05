#!/bin/bash
# run.sh SCRIPT [ARGS]: run packages/SCRIPT in the image idrac6-pkg-tc (docker build -t idrac6-pkg-tc - < packages/Dockerfile), without network. Build trees live in
# the container's /tmp and disappear with it; results go to work/pkg/out.
cd "$(dirname "$0")/.."; mkdir -p work/pkg/out
s=$1; shift
exec docker run --rm --network none -u 0 -e SOURCE_DATE_EPOCH=1796256000 -e JOBS="${JOBS:-8}" -v "$PWD:/p:ro" -v "$PWD/work/pkg/out:/out" \
  -v "$PWD/work/292/rootfs:/dell:ro" idrac6-pkg-tc bash -c '
  /p/packages/cc.sh /p/work/tc/root /dell && export PATH=/opt/dell/bin:/opt/oabi/bin:$PATH && "$@"; e=$?; chown -R '"$(id -u):$(id -g)"' /out; exit $e' _ "/p/packages/$s" "$@"
