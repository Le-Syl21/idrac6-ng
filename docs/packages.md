<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/packages.md)

# Open source components: what is in Dell's 2.92, what we replace

State of 2026-12-03. Versions of Dell's files were read in the binaries of the extracted root file system
(strings, symbol tables); "upstream" was read on the projects' own sites. `packages/elfdep.py` lists who
needs which library and which symbols; `packages/abi.py` compares two builds of a library.

The frame, none of which can change: kernel 2.6.23.1, ARM OABI with software floating point, glibc 2.3.6
with LinuxThreads, and Dell's closed programs linked to it.

## Replaced

| Component | Dell | Ours | How it fits |
|---|---|---|---|
| OpenSSH (sshd, ssh-keygen, ssh, scp, sftp, sftp-server) | 7.4 | 10.6p2 | dynamic against Dell's libc and libpam (PAM modules must be loaded with dlopen), OpenSSL 3.5.10 static inside, not exported |
| OpenSSL for Dell's programs (libssl, libcrypto, openssl) | 1.0.2h | 1.0.2u + Debian ELTS (Freexian) u11 patches, up to CVE-2025-9230 | same SONAME; 4091 and 604 symbols, none that anybody imports is lost; neither has symbol versions |
| BusyBox | 1.8.2 | 1.36.1 + 43 patches of fixes | no command is lost: 211 names, 196 served by ours, 15 by Dell's binary, see below |
| bash | 3.2.0 | 5.3.20 | used by four boot scripts; Dell's runs code from environment variables (CVE-2014-6271, proved with qemu-arm) |
| zlib | 1.2.3 | 1.4 | same SONAME, only internal symbols lost |
| libxml2 | 2.9.0 | 2.9.14 + Debian bookworm u6 | same SONAME and LIBXML2_* versions; lost symbols (xmlExp*) are imported by nobody |
| libpng | 1.2.20 | 1.2.59 | 207 symbols, 0 lost |
| libcurl | 7.17.0 | 8.23.0 | public interface; HTTP only, as Dell's. Patch: see below |
| net-snmp core, agent, helpers | 5.4.1 | 5.4.4 | Dell's MIB modules and snmpd stay; changes file: CVE-2008-4309 among others |

`packages/sources.txt` pins every source by SHA-256; `fetch.sh` also checks upstream's signature where the
key is in `packages/keys`. Checksum only: libpng, the Debian patch sets, OpenSSL 1.0.2u, net-snmp, OpenLDAP.

What Dell's dynamically linked programs can never get: TLS 1.3, ChaCha20 (OpenSSL 1.0.2 has neither), and any
OpenSSL fix nobody publishes for 1.0.2 any more. HTTPS stays TLS 1.2 until appweb is replaced.

BusyBox 1.36.1 is the owner's choice: the last release upstream labels "stable" (1.38.0, labelled "unstable", was
built and tested before it). Upstream has not published a 1.36.2: its 1_36_stable branch ends at 1.36.1.

Rule of the owner: every service of the original stays, with Dell's setting. Telnet stays too, off by default as in
Dell's `/etc/pm.conf` (`pm_bool_telnet_enabled, bool, true, false`), a file we do not touch.

### OpenSSH: Dell's login flow, and the old kernel

Dell's sshd (disassembled) differs from 7.4 in two places, both ported in
`packages/patches/openssh-10.6p2-idrac6.patch`: every name logs in as the Unix user `racuser`, with the home
directory libosi gives for the account; and a message when PAM refuses a session (limit reached). Only
`sshd-session` links libosi and libaim.

| Wanted by OpenSSH 10 | On this kernel |
|---|---|
| seccomp filter, no_new_privs | none (3.5); sandbox is `rlimit`, plus chroot to /var/empty and uid sshd |
| ppoll, pselect6 | not on ARM 2.6.23; OpenSSH's own pselect with a self-pipe |
| getrandom | none; OpenSSL 3.5 reads /dev/urandom after waiting on /dev/random |
| closefrom, accept4, F_DUPFD_CLOEXEC, O_CLOEXEC | compatibility code; `cc.sh` hides the last two from all programs |

Privilege separation is now real (Dell ran with it off): a monitor as root, the pre-authentication process as
`sshd`, the session as `racuser`. Algorithms: Ed25519, ECDSA P-256 and RSA 3072 host keys (an existing RSA
key is kept, DSA deleted); mlkem768x25519, sntrup761x25519, curve25519, ecdh-p256; ChaCha20-Poly1305, AES-GCM,
AES-CTR; umac-128-etm and SHA-2 MACs. Gone: ssh-rsa SHA-1 signatures, SHA-1 and RIPEMD MACs, finite field
Diffie-Hellman (and the moduli file, 553 KB copied to flash at each boot). Clients without curve25519
or ECDH P-256, and without one of these ciphers and MACs, no longer connect.

`ClientAliveCountMax 0` no longer ends idle sessions (OpenSSH 8.2 on): `ChannelTimeout` and
`UnusedConnectionTimeout` do. Not kept, nothing calls them: ssh-add, ssh-agent, ssh-keyscan, ssh-keysign,
ssh-pkcs11-helper. No Subsystem sftp: the shell is clpd, which never ran it.

Entropy: the kernel starts empty at each boot. `I_2000_random_seed.sh` stores 512 bytes in flash and mixes them
in (no credit), called by `preinit.sh`, which the builder edits (the boot scripts are a list); before the very first key, `sshd.startup` waits, 120 s at most, for 128 bits in the pool.

### BusyBox: what stays with Dell's binary

Dell's binary has 211 applets and the image 211 links, one for each. All 211 links are still there, at the same place.
Ours has 200 applets: 198 of those 211, plus `mim` and `nologin`, which have no link. 194 links go to ours, 17 to
Dell's binary, kept whole as `/bin/busybox.dell`:

| Name | Why Dell's |
|---|---|
| init, linuxrc, halt, reboot, poweroff | Dell writes U-Boot's boot record through /dev/aess_memdrv there; upstream does not |
| getty, login, telnetd, vlock | linked with Dell's PAM and `racuser`; getty has Dell's options (`-H AVOCENT -u root -a`) |
| fdisk, arp (ours has them, not linked) | their output is parsed: `fdisk -lu` by mountMaser.sh and formatHDimg.sh, `arp -n` by a Dell program |
| mount, umount | Dell's umount frees the loop device by default, 1.36 only with `-d`; fullfw remounts the scratchpad with a plain umount/mount, and with the 8 loop devices taken (real hardware) the scratchpad stayed unmounted and firmware uploads failed |
| runlevel | upstream still has it; no script calls it, kept as it was |
| catv, length, lzmacat | not in upstream's 1.36.1 |

`packages/applets.sh` checks all 211 in the running guest.

#### Fixes after 1.36.1

`packages/patches/busybox-1.36.1/`, one file per fix, applied in order. "up" is a commit of git.busybox.net after
1.36.1 (test suite changes left out), "Deb" a patch of Debian's 1:1.38.0-3 (.dsc on deb.debian.org). The link from a
CVE to a fix is the Debian security tracker's or the commit's own, unless marked (*): then it is our reading of the
description.

| File | Source | CVE |
|---|---|---|
| 0001, 0005, 0006, 0028 (ash) | up 3e83699ce, d417193cf, ed4a24dfd, 5eee8017a | 0005: CVE-2022-48174 |
| 0034 (ash) | up a448b6d5b, a forward declaration moved | CVE-2026-38754 |
| 0040 (ash) | Deb | CVE-2026-38755 |
| 0002, 0004, 0009 (awk) | up 5dcc443db, 113685fbc, 49340d93e | 0002: CVE-2021-42380 |
| 0003, 0010 (awk) | up 0256e00a9, 38335df9e | CVE-2023-42364, CVE-2023-42365 |
| 0008 (awk) | up fb08d43d4 | CVE-2023-42363 |
| 0016, 0039 (awk) | up 15666f3e9; Deb | 0039: CVE-2023-42366 |
| 0037 (one line moved), 0038 (awk) | Deb | CVE-2026-38753, CVE-2026-38752 |
| 0011 (tar, cpio...) | up 9a8796436 | CVE-2023-39810 (an option, off by default upstream, on in ours) |
| 0012, 0017, 0043 (tar) | up f5e1bf966, 436223e2b; Deb | CVE-2025-46394 |
| 0013, 0014, 0036 (tar) | up 3fb6b31c7, 599f5dd8f, build part of c8eb86140 | CVE-2026-26157, CVE-2026-26158 |
| 0026, 0027 (tar) | up 5da20102b, 382008b3f | CVE-2026-108119 (*) |
| 0025 (bunzip2), 0033 (unzip) | up 14f6b6b58, b3df05ff7 | |
| 0020-0022, 0032, 0035 (dpkg) | up e2c5cc042, 43a9d7d31, f5a4a02a1, aac079e98, d5cc94063 (a comment left out) | CVE-2026-88835 (*), CVE-2026-88842 (*) |
| 0029, 0031 (rpm) | up 5450a8ed7, 9e5f17708 | |
| 0007, 0018, 0030 (udhcpc) | up e265c8d4c, fd1972099, 56e9d36bb | CVE-2026-88833 (*) |
| 0019, 0024 (httpd) | up 339e3c62f, b829bba95 | CVE-2026-88831 (*) |
| 0023 (passwd, group) | up c2dec52d3 | CVE-2026-88839 (*) |
| 0015 (svlogd) | up cd8427b8e | |
| 0041 (wget), 0042 (netstat) | Deb | CVE-2025-60876, CVE-2024-58251 |

Not taken: udhcpc6, ftpd, tftpd, nslookup's big version, volume_id and TLS are not in our build; mount for users other
than root (CVE-2026-88838), our binary is not setuid; yescrypt in httpd (CVE-2026-88837), glibc 2.3.6 has none.
Open, the tracker names no fix: CVE-2026-124747 (wget, FTP resume), 124745 (tar; 0027 is in this area), 124744 (cpio),
124737 (tftp client with a small block size), 92205 and 90954 (archives, dpkg-deb), 124739, 124738, 88834, 88829
(httpd). Dell's firmware starts no BusyBox httpd, and what it does not start can still be run by hand.
Dell's 1.8.2 binary stays in the image: the 15 names above have none of these fixes.

Ported to ours: the two workarounds of Dell's ash (execve tried again on EFAULT; a command killed by SIGSEGV run
again once), the column layout of `ps` (fullfw runs `ps | cut -c 23-`), `udhcpc -H`. Added: `mdev -s` for a
kernel without /sys/dev, a chmod after mkdir (JFFS2 of this kernel stores the mode without the umask: 0755 in
memory, 0777 after the next mount; 1.8.2 happened to chmod), ppoll/utimensat/futimens, `dmesg` printing levels (a boot script cuts them off).
`packages/bbcmp.py` compares applets and options, `packages/bbout.sh` the output, in the running machine.

### libcurl

Dell's CIM client logs in to sfcbd with an empty user and password; curl 7.17 sent "Authorization: Basic Og==",
curl 8 sends nothing and every racadm over SSH fails with "Invalid username/password". The patch restores it.

### appweb and IPv6

`MprSocket` never initialises the member that chooses IPv6, so with Dell's OpenSSL appweb happened to listen on
`::`, with another one on 0.0.0.0. The builder changes four instructions of `MprSocket::openServer` in Dell's
`libappweb.so` (it stops if they are not the ones it knows) to set that member: the only change to a Dell binary,
described in docs/dell-changes.md. A first version wrote `Listen [::]:port` instead: the HTTPS requests were then
not attributed to the SSL virtual host, the session cookie lost `secure` and the redirects said `http://`. A copy
of IPv6 connections to an IPv4 appweb was tried too: appweb saw those clients as 127.0.0.1.

### bash 5.3 and the shell scripts

Four scripts start `/bin/bash` (`S_7600_appweb.sh`, `S_7601_dataserver.sh`, `syslog.sh`, `ifplugd`), guiDataServer does
for the diagnostics console, dhcp6c for `network-functions`. Dell's bash and ours, in the same guest: `bash -n` of the first
two gives the same; `-x` traces of both `restart`, `syslog.sh restart` and `reconfig`, `ifplugd status`, a bad argument
and `change_resolv_conf` run the same commands, but for the order of pipeline members and the way words are
quoted in the trace ($'\t'), and "Killed" of a child is reported with its line. The diagnostics page (`arp`) answers.
Shellshock: CVE-2014-6271, 6277, 6278, 7169, 7186, 7187 checked; 5.3.20 refuses all, Dell's is vulnerable to 6271 and 7169 and
crashes on 7186 and 6277.

`/bin/sh` is BusyBox ash: `ash -n` of 70 files that start with `#!/bin/sh` (or the typo `#/bin/sh`) gives the same
verdict and exit code in Dell's 1.8.2 and in 1.36.1 (three have syntax errors in both: `brorch_backup.sh`,
`S_7010_snmpd.sh`, `network-functions`, the last one being for bash). What they print at boot was compared by
`test.sh diff`, the commands they parse by `bbout.sh`; no other script was run line by line.

## Left, and why

| Component | Why |
|---|---|
| glibc 2.3.6 | Dell's programs and kernel modules loader depend on its LinuxThreads; a newer one needs a newer kernel. Its resolver and gethostbyname bugs stay reachable through names the machine looks up |
| appweb 2.4 (80, 443) | Dell's modules are compiled against its internals (C++); the way out is replacing the web application |
| ipmiextd, fullfw (udp 623), avct_server (5900) | closed |
| Linux-PAM 0.81.8 | Dell's modules use pam_modutil and internals; 1.x drops some |
| Heimdal 1.2.1, cyrus-sasl 2.1.23, OpenLDAP 2.4.32 | Active Directory login; 21, 8 users. SONAMEs changed (Heimdal 7, sasl .so.3). OpenLDAP 2.4.59 would fit the SONAME but needs SASL headers of 2.1.23; outgoing to a configured server only. Login against a Samba DC checked as they are (`docs/active-directory.md`) |
| libsqlite3 3.4.1, libxslt, uriparser, ldns, unzip | local data only |
| sfcb 1.2.5 (127.0.0.1:5988), openwsman | Dell providers and plug-ins compiled against them |
| libnetsnmpmibs, libnetsnmptrapd, snmpd | Dell code inside |
| dhcp6c, nsupdate (BIND 9 static), portmap, msmtp, sysklogd, tcpdump, ethtool, iptables 1.4.0, e2fsprogs 1.40.7, ifplugd, gdb | static or local tools. By exposure the next ones are dhcp6c (IPv6 off by default) and msmtp (linked to the new OpenSSL already) |

## Java and ActiveX

Removed: the 3 ActiveX `.cab` of `usr/local/www/software` (4.65 MB), `viewer.esp`, `activeXViewer.esp`,
`rac5vkvm.js`, `winkvm.asp`, `winvkvm.htm`. The 16 Java jars of `software/` (3.07 MB) are kept, only for thick clients
such as DomiStyle/docker-idrac6 that download them from the iDRAC; our pages do not use them. `sclogin.html` (smart card login) was a page around an ActiveX control: it now says so.

Still naming them: `vkvm.html` and `sysSummary.jsesp` (console buttons, now 404 for ActiveX; the Java launcher
file still comes, and its jars are there again), `blank.html` (a `/plugins/vm/rac5vm.cab` that Dell no longer shipped),
`appweb.conf` (`Location /viewer.jnlp`, kept: the new console uses its one-time credentials), guiDataServer
(writes the jnlp), libavctAuth, libDataHandler.
