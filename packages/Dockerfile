# The toolchain image plus what some packages need on the build side.
FROM idrac6-tc
RUN apt-get update -qq && apt-get install -y -qq gcc libc6-dev bison flex autoconf >/dev/null && rm -rf /var/lib/apt/lists/*
