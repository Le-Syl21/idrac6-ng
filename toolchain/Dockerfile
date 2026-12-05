FROM debian:13
RUN apt-get update -qq && apt-get install -y -qq qemu-user qemu-system-arm python3 make perl file binutils-multiarch ca-certificates curl xz-utils bzip2 patch cpio util-linux-extra gdb-multiarch >/dev/null && rm -rf /var/lib/apt/lists/*
