<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/firmware-2.92.md)

# Firmware 2.92 (A00), checked by us on 2026-12-03

`ESM_Firmware_KPCCC_LN32_2.92_A00.BIN`, SHA-256
`c2fbde2908677ff77c8095e263320941d9f6b6d9fc0df26b5f75ae9ed293dcb6` (as on Dell's page).
Unpacked by `tools/extract.py`, which executes nothing of it.

| Part of `firmimg.d6` | Offset | Size | CRC32 |
|---|---|---|---|
| header (v1, 3 images, 2.92 build 5, `WHOV`) | 0 | 512 | OK |
| kernel (uImage, 2019-01-16) | 0x200 | 4479968 | OK |
| rootfs (cramfs) | 0x445e00 | 52207616 | OK |
| U-Boot 1.2.0, Avocent 1.13.8, Whoville | 0x360fe00 | 142904 | OK |

- Every regular file and link of `vendor/idrac-rootfs` (its `.gitkeep` aside) is identical to ours.
- U-Boot's own strings: header, kernel, rootfs and U-Boot **CRC** checks, a "Firmware Recovery
  Option" menu and a `RECOVER>` prompt; nothing about a signature. Strings only, not
  disassembled, and the update path on the running firmware is not studied yet.
- Dell's page lists R310, R410, R510, R610, R710, T310, T410 and T610.
- OpenSSL 1.0.2h, OpenSSH 7.4, BusyBox 1.8.2, GCC 3.4.5. `kverify` is Heimdal's Kerberos
  tool, not a firmware check.

## Web server (read, not run)

- `S_7600_appweb.sh` fills `usr/local/etc/appweb/appweb.conf.template` (plain text: `Listen`,
  ciphers, handlers) at each start, from the settings store (`aim_config_get_*`).
- `S_7602_appweb_monitor.sh` kills appweb after repeated checks with more than 8 sockets in CLOSE_WAIT: a proxy must
  close its connections cleanly.
- Handlers: `/data`, `/csvdata`, `/bindata`, `/textdata` (guiDataServer), `/wsman`, `/fwupload`,
  `/viewer.jnlp`, captures under `/tmp`.

## SSH server (read, not run)

- OpenSSH 7.4, `UsePrivilegeSeparation no`, DSA host key still made, MACs
  `hmac-sha1,umac-64,hmac-ripemd160`, ciphers AES-CTR only. `KexAlgorithms` not set.
- PAM: LDAP or local accounts through Dell's modules, `maxsessions=2`. Public keys allowed when
  the Enterprise card is present (`ameastatus_bool_amea_present`).
- The config is copied from the image at each boot, then edited by `sshd.startup` (port, timeout).
- `iptables` and the filter table exist; no NAT module found.
