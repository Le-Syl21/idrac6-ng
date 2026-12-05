#!/bin/sh
# wrap.sh ROOT: let qemu-arm run the ARM compiler of ROOT as /opt/oabi/bin/oabi-{gcc,ar,...}.
# The compiler's sub-programs become host scripts, so no binfmt registration is needed.
set -e
R=$1; B=/opt/oabi; mkdir -p $B/bin $B/libexec
for p in cc1 collect2; do
  printf '#!/bin/sh\nexec qemu-arm -L %s %s/usr/lib/gcc/arm-linux-gnu/4.3/%s "$@"\n' $R $R $p > $B/libexec/$p
done
for p in as ld ar ranlib strip nm objdump; do
  [ -e $R/usr/bin/$p ] || continue
  printf '#!/bin/sh\nexec qemu-arm -L %s %s/usr/bin/%s "$@"\n' $R $R $p > $B/bin/oabi-$p
  cp $B/bin/oabi-$p $B/libexec/$p
done
G=$R/usr/lib/gcc/arm-linux-gnu/4.3
cat > $B/bin/oabi-gcc <<END
#!/bin/sh
exec qemu-arm -L $R $R/usr/bin/gcc-4.3 -B$B/libexec/ -B$G/ -B$R/usr/lib/ -isystem $G/include -isystem $G/include-fixed -isystem $R/usr/include -L$G -L$R/usr/lib -L$R/lib "\$@"
END
chmod +x $B/bin/* $B/libexec/*
