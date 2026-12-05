<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/dell-changes.md)

# What changes in Dell's firmware

**No Dell program was modified, except one fix of four instructions in Dell's build of Appweb 2.4.2 (Mbedthis,
open source).** The web application was replaced by ours, and the open-source software of the firmware was
updated. The kernel and U-Boot are Dell's, byte for byte, and so is the image header except the version
(`firmware/verify.py`).

## The version: 2.95 (Build 01)

The firmware calls itself 2.95 (Build 01); its name stays Dell's. The image header's version bytes (8-10: major,
minor, build) are 2, 95, 1 instead of 2, 92, 5, and the first line of `/etc/fw_ver` is `2.95.01` instead of
`2.92.05` (its other lines, the build date, are Dell's). racadm then shows "Firmware Version = 2.95", "Firmware
Build = 01", and the web data API `fwVersion` "2.95 (Build 01)". `build.py --only-removal` keeps Dell's version.

Why 2.95 and not a new major number: Dell's own updater (`/avct/sbin/os`, `threadFirmwareUpdate`) reads only the
header's minor number and compares it with what the board needs. It refuses a minor of 79 or less when
`/tmp/blk_dwngrde` exists, gives up silently on a system revision II board when the minor is 40 or less (the update
page then stays at 10 %), and refuses a minor below `/tmp/minfwver`, which `fullfw` sets to 65 when it finds
Westmere CPUs. A minor above Dell's 92 passes on every board.

Everything below is done by `firmware/build.py` from the user's own `firmimg.d6`. Each change checks what it
replaces and stops the build if the text or bytes are not the ones expected.

## The one binary fix: Appweb's listening socket

File: `usr/local/lib/appweb/libappweb.so.2.4.2` (also reached as `libappweb.so` and `libappweb.so.2`, three
copies in the cramfs). Function `MprSocket::openServer`, file offset **0x5e354**, 16 bytes.

The bug: openServer chooses between an IPv6 socket on `::` and an IPv4 one on `0.0.0.0` by a member of the
object at offset +80 (`ipv6`), which no constructor sets. The choice depends on what the heap held before: with
Dell's OpenSSL 1.0.2h appweb listened on `::` (IPv4 and IPv6), with OpenSSL 1.0.2u on `0.0.0.0` only (no IPv6).

| | Bytes | ARM (little endian) |
|---|---|---|
| before | `1c301be5` | `ldr r3, [fp, #-28]` (the MprSocket) |
| | `503093e5` | `ldr r3, [r3, #80]` (member `ipv6`) |
| | `000053e3` | `cmp r3, #0` |
| | `4200000a` | `beq` +0x110 (IPv4 path) |
| after | `1c201be5` | `ldr r2, [fp, #-28]` |
| | `0130a0e3` | `mov r3, #1` |
| | `503082e5` | `str r3, [r2, #80]` (ipv6 = 1) |
| | `0000a0e1` | `nop` (`mov r0, r0`) |

The IPv6 path is then always taken: one socket on `::`, which also takes IPv4 clients (IPv4-mapped), as Dell's
own image did by chance. The 16 bytes must be found exactly once in the file, or the build stops.

Why not another way:

- `Listen [::]:443` in `appweb.conf` sets the member, but appweb then no longer attributes the HTTPS requests
  to the SSL virtual host: the session cookie loses `secure` and the redirects say `http://`.
- A front program on IPv6 copying to appweb on IPv4 (tried): appweb sees every IPv6 client as 127.0.0.1, so its
  logs and the blocking of failed logins per address go wrong.
- Rebuilding Appweb 2.4.2 from its sources: Dell's modules (`libDataHandler.so`, `libavctAuth.so`...) are C++
  built against Dell's build of it; the same layout and behaviour would have to be proved for all of them.

Checked in QEMU by `packages/test.sh`: listeners `:::443` and `:::80`, the login cookie has `secure`, `http://`
is redirected to `https://`.

## Dell's text files that are edited

| File | Exact change |
|---|---|
| `usr/local/www/start.html` | `location.href = "/login.html"` becomes `location.href = "/public/<hash>/index.htm"` (our pages) |
| `usr/local/www/index.html` | after `var TOKEN_VALUE1 = "<%=ranKeyValue1%>";` adds `function html5Console(media)`, which opens `/public/<hash>/index.htm#/console?ST1=<TOKEN_VALUE1>&ST2=<TOKEN_VALUE>` (and `&media=1`) in a new tab |
| `usr/local/www/index.html` (single sign-on) | after the same line also adds one line: when Dell's frame is opened at the top with a session and not from Dell's `/login.html` (the way back to Dell's pages), it goes to `/public/<hash>/index.htm#/sso?ST1=..&ST2=..`, so a Kerberos (Negotiate) login lands on our pages with its session |
| `usr/local/www/ssologin.html` | the body of the iDRAC's 401 Negotiate (shown when the browser sends no ticket): adds one line that goes to our login page, `#/sso-failed` |
| `usr/local/www/login.html` | adds one line: with `ErrorMsg=Single Sign-On...` in its address (a ticket the iDRAC refused), it goes to our login page, `#/sso-failed` |
| `usr/local/www/vkvm.html` | `window.open( "viewer.jnlp(` (1) and `window.open( "/data?type=jnlp&get=vmStart(` (1) become `top.html5Console(false, "viewer.jnlp(` and `top.html5Console(true, "/data?type=jnlp&get=vmStart(`; `top.activeXWindow = window.open(actURL,` (2) becomes `top.activeXWindow = top.html5Console(/vmOnly=true/.test(actURL), actURL,` |
| `usr/local/www/sysSummary.jsesp` | the same three replacements (2, 4 and 4 occurrences) |
| `usr/local/www/functions.js` | the console relay's port joins the ports that `ChkUniquePort` compares (services.html, vkvmconfig.html, remoteSyslog.html, ldapmgmt.html): after `gl_portIdx.GLServerPort     = 6;` adds `gl_portIdx.relayPort        = 7;`; in `LoadUniquePort`, after the line of `remoteSyslogPort`, adds `LoadRelayPort();`; before `function ChkUniquePort()` adds `function LoadRelayPort()`, which reads `/public/relay.json` (a synchronous request) and puts its `"port"` at index 7, or nothing if it cannot be read. CRLF kept |
| `usr/local/www/sclogin.html` | replaced by a short page: smart card login needed the ActiveX control, which is gone |
| `usr/local/lib/appweb/mime.types` | adds the line `image/svg+xml svg` before `image/tiff tiff tif` |
| `usr/local/etc/appweb/appweb.conf.template` | `SSLCipherSuite ${SSL_CIPHER_SUITES}` becomes `SSLCipherSuite !kEDH:!aNULL:!eNULL:!EXP:!LOW:!RC4:!SSLv2:${SSL_CIPHER_SUITES}`: appweb offered DHE with a 1024-bit group first, which OpenSSL 3 clients refuse ("dh key too small"); also no null, export, low or RC4 ciphers, whatever the setting |
| `etc/init.d/preinit.sh` | after `source /etc/sysapps_script/I_1210_sysklog_syslogd.sh` adds `sh /etc/sysapps_script/I_2000_random_seed.sh` |
| `etc/init.d/postinit.sh`, `etc/init.d/postinit_adv.sh` | after `/etc/sysapps_script/S_7600_appweb.sh start` adds `/etc/sysapps_script/S_7650_idrac6_relay.sh start` |
| `etc/ssh/sshd_config`, `etc/sysapps_script/sshd.startup` | replaced by ours (`firmware/overlay/`), for OpenSSH 10 |

`viewer.jnlp` (served by Dell's data handler) is unchanged: the console page takes its tokens there.
Dell's `/login.html` and the pages behind it still work.

## Dell's files that are removed

- ActiveX clients: the 3 `.cab` of `usr/local/www/software/` (`AVCT_KVM_VM.cab`, `rac5scl.cab`, `scadplugin.cab`,
  4.65 MB, Internet Explorer only), and the pages that only load Java or ActiveX: `viewer.esp`, `activeXViewer.esp`,
  `rac5vkvm.js`, `winkvm.asp`, `winvkvm.htm`.
- **Kept on purpose:** the 16 Java jars of `usr/local/www/software/` (`avctKVM.jar`, `avctKVMIO*.jar`, `avctVM*.jar`,
  `avctJPCSC*.jar`, `jpcsc.jar`, 3.07 MB). Our pages do not use them; they stay only for thick clients that download
  them from the iDRAC, such as DomiStyle/docker-idrac6 (Dell's viewer under Java 8 in a container), or Dell's viewer
  started by hand. The `.cab` would not fit as well: 7.7 MB were free in the root partition, 4.77 MB are left with
  the jars.
- OpenSSH programs that nothing in the firmware calls: `bin/ssh-add`, `bin/ssh-agent`, `bin/ssh-keyscan`,
  `libexec/ssh-keysign`, `libexec/ssh-pkcs11-helper`, `etc/ssh/moduli`.

## Open-source components replaced

| Component | Dell | Ours |
|---|---|---|
| OpenSSH (sshd, ssh-keygen, ssh, scp, sftp, sftp-server; new sshd-session, sshd-auth) | 7.4 | 10.6p2, OpenSSL 3.5.10 static inside |
| OpenSSL for Dell's programs (libssl, libcrypto, openssl) | 1.0.2h | 1.0.2u + Debian ELTS patches |
| BusyBox | 1.8.2 | 1.36.1 + fixes; 17 applets stay on Dell's binary, kept as `bin/busybox.dell` (links `linuxrc`, `init`, `halt`, `reboot`, `poweroff`, `getty`, `login`, `telnetd`, `vlock`, `fdisk`, `arp`, `mount`, `umount`, `runlevel`, `catv`, `length`, `lzmacat`); `mount`/`umount` because Dell's umount frees the loop device by default (1.36 only with `-d`): fullfw remounts the scratchpad with a plain umount/mount, and with the 8 loop devices taken the firmware upload failed |
| bash | 3.2.0 | 5.3.20 |
| zlib | 1.2.3 | 1.4 |
| libxml2 | 2.9.0 | 2.9.14 + Debian patches |
| libpng | 1.2.20 | 1.2.59 |
| libcurl | 7.17.0 | 8.23.0 |
| net-snmp core, agent, helpers | 5.4.1 | 5.4.4 |

Same file names and SONAMEs; details and checks in docs/packages.md.

## Files that are added

- `usr/local/www/public/<hash>/`: the web pages (`webui/site`, `index.htm` with its security policy), the
  language packs made from the user's firmware (`langpack/`), and the console (`console/`: page modules, decoder
  worker, `codec.wasm`).
- `usr/local/bin/idrac6-relay` and `etc/sysapps_script/S_7650_idrac6_relay.sh`: the console relay
  (docs/console.md), WebSocket over TLS on port 5901 or the port set in our configuration page.
- `usr/local/www/public/relay.json`: a link to `/tmp/idrac6-relay.json`, where the relay writes the port it uses.
- At run time, on the flash: `/flash/data0/idrac6/relay-port`, the relay's port when it was set (not in the image).
- `etc/sysapps_script/I_2000_random_seed.sh`: keeps a random seed across boots.
- `bin/busybox.dell` (Dell's BusyBox, renamed), `libexec/sshd-session`, `libexec/sshd-auth` (OpenSSH 10).

Dell's `avct_server` (port 5900), `guiDataServer`, `appweb` and their modules are unchanged and run as before.
