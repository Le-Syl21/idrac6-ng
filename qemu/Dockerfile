FROM debian:12
RUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git gcc g++ make ninja-build pkg-config python3 libglib2.0-dev libpixman-1-dev zlib1g-dev libfdt-dev libslirp-dev flex bison cpio util-linux-extra gdb-multiarch bzip2 patch curl fdisk e2fsprogs socat openssh-client >/dev/null && rm -rf /var/lib/apt/lists/*
