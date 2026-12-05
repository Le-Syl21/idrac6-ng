<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/plan.md)

# Plan

## Decision (the owner, 2026-12-03)

Modernise the Dell firmware 2.92: understand it, drop the Java console for standard HTML5, update
what can be. **The Dell kernel (2.6.23.1) and its drivers may stay as long as SSH and HTTPS are
secured.**

## Measured on our extraction

- libc 2.3.6, OpenSSL 1.0.2h (`libssl.so.1.0.0`), OpenSSH 7.4, BusyBox 1.8.2.
- `sshd` links Dell's own libraries (`libaim`, `libosi`, `libosAbs32`): not a stock OpenSSH.
- About 60 programs and libraries link libssl/libcrypto 1.0.0, closed ones included
  (`fullfw`, `avct_server`, `appweb`): the library can only be replaced by another 1.0.2.
- Busybox, openssl and sshd start under `qemu-arm` with the extracted rootfs as prefix.
- `usr/local/www/software` (Java, ActiveX) is about 7.5 MB. Rootfs partition: 56 MB in U-Boot
  1.70's source, image 52.2 MB. 112 MiB of RAM seen on an R610.
- The 24 modules of `lib/modules/` each have a Makefile entry in Dell's 2.92 source; its config
  has `CONFIG_AEABI` off (OABI only). Not built.

## Design: proxies in front (the owner, 2026-12-03)

Dell's servers stay, bound to 127.0.0.1; ours, with a static current OpenSSL, face the network.

- HTTPS: TLS front on 443, reverse proxy to appweb.
- SSH: our server takes the login, opens a session on the old sshd, relays the terminal.
- Console: HTML5 page and WebSocket on the HTTPS front, Avocent protocol to 127.0.0.1:5900.
- BusyBox: tried later, kept only if it works.

To check: whether Dell counts failed logins per address (everyone would be 127.0.0.1); whether
appweb ties a session to an address; redirects and JNLP that use the server address; memory;
handshake time on the ARM926 (prefer ECDSA P-256, X25519, ChaCha20).

## Toolchain (works under QEMU, 2026-12-03)

Debian lenny's `arm` port (OABI, GCC 4.3.2, glibc 2.7), its compiler run by qemu-user in a
container: `toolchain/`. A static program built with it has `swi 0x9000xx` syscalls and runs under
`qemu-arm -cpu arm926`. Floats use FPA instructions; Dell's config has `CONFIG_FPE_NWFPE`, which
emulates them. QEMU is laxer than the chip, according to idrac6-modern: real hardware decides.

## Steps

1. [x] OABI toolchain that builds a program running under QEMU
2. [ ] SSH proxy
3. [ ] HTTPS reverse proxy
4. [ ] HTML5 console served by that front; then remove Java and ActiveX
5. [ ] OpenSSL 1.0.2h to 1.0.2u for what still links it; BusyBox
6. [ ] Keep every other service of the original (Telnet, SNMP, WS-Man, remote RACADM, IPMI over LAN, port 5900) with its setting; Telnet off by default. Nothing is cut.
7. [ ] Rebuild the image, check CRCs and size; only then discuss a spare machine

## Proved under QEMU (2026-12-03)

Static OpenSSL 3.5.10 (LTS) builds with the OABI toolchain, no error, 5 minutes
(`toolchain/build_openssl.sh`). `spike/tls13.c`, linked to it, is 3.0 MB stripped and serves
TLS 1.3 (AES-GCM, ChaCha20) and TLS 1.2 ECDHE-ECDSA to a current curl, refuses TLS 1.1, and
answered 44 requests in a row on `qemu-arm -cpu arm926`. Not measured: speed and memory on the
chip, randomness at boot on 2.6.23 (no getrandom: /dev/urandom), the Dell kernel itself.
