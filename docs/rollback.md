<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/rollback.md)

# The way back to Dell's firmware

What was proved here was proved in QEMU (docs/qemu.md), with the normal pages and commands, on a throwaway state.
U-Boot does not run in the emulator; see the last section for the first trial on a real iDRAC6.

Dell's file: `firmimg.d6` of 2.92 build 5, 56831032 bytes, not in this repository. Check it before anything else:

    f3c0ef5f2cf522841922334dca9b3fe92066d9dca621984c6e213aa151a38093  firmimg.d6

Keep a copy of it, and of the settings, outside the server. Our image says 2.95 (Build 02) and keeps Dell's kernel
and U-Boot, byte for byte; `firmware/verify.py` checks that. The iDRAC keeps two firmwares (kernel and root file system);
an update writes the standby one and makes it active, so the previous one stays until the next update.

| Way back | Needs | Proved in QEMU | Not proved |
|---|---|---|---|
| 1. Dell's update page, in our image | our image boots, web login | all of it, partition written and activated | U-Boot starting it |
| 2. Rollback button of that page | the same, and Dell's firmware still the standby one | all of it, active partition switched | U-Boot starting it |
| 3. `racadm fwupdate` by SSH | SSH login, a TFTP server for an update | the command runs and shows help and status | update and rollback by this command |
| 4. U-Boot's own fallback | nothing | nothing | everything |
| 5. U-Boot recovery by serial and TFTP | serial console of the iDRAC, TFTP server | nothing | everything |

## 1. Dell's update page

1. Open `https://IDRAC/login.html` (our pages are elsewhere, Dell's keep their names) and log in.
2. Remote Access, iDRAC6, Update (or `fwupdate.html`): choose Dell's `firmimg.d6`, Upload. It goes to `/mnt/scratchpad`,
   which has 58.5 MB; about a minute in the emulator.
3. The page shows current and new version: 2.95 (Build 02) and 2.92 (Build 05). Leave "Preserve Configuration" checked, Next, confirm.
4. About 3.5 minutes in the emulator (the page warns not to interrupt it). The iDRAC resets.
   Do not close the browser between upload and Next: the page then stays locked (the update belongs to that session); in
   the bench a restart of the iDRAC freed it.

Proved: from our image with the standby partitions emptied first, kernel and root file system of Dell are found byte for
byte in the standby partitions, and the active flag of the partition table has moved to them. The same the other way
round, from Dell's 2.92 to our image. SPI flash with U-Boot: unchanged (the update did not touch its 142904 bytes).

## 2. Rollback button

Same page, Rollback, Next, confirm. It moves the active flag to the other partitions and resets, in seconds. It needs the
other firmware to be there: after one update from Dell's to ours, that is Dell's. After two updates to ours in a row it is
ours: then use 1.

## 3. racadm by SSH

    racadm fwupdate -s                                    # status
    racadm fwupdate -g -u -a TFTP-SERVER -d PATH          # update; firmimg.d6 in PATH (rename idrac6-ng-VERSION.d6)
    racadm fwupdate -r                                    # rollback

In our image the command starts with our libraries, prints Dell's help and answers "not currently in progress".
`idrac_fwtool` without arguments ends with "Segmentation fault" in Dell's firmware and in ours alike (it has no usage
text); it was not used. The emulated network reaches no TFTP server: the update by this way is not proved.

On early iDRAC6 firmware (1.98 for one) the TFTP client stops after a few megabytes. [idrac6-tftp-workaround](https://github.com/VaylenGit/idrac6-tftp-workaround)
then flashes the same `.d6` over HTTPS, through the upload of way 1, from one Python script.

## 4 and 5. U-Boot

Nothing of this can be proved: the emulator starts the kernel itself, and Dell's U-Boot prints nothing in it (tried as
boot ROM, as kernel and without either). From the texts inside U-Boot 1.2.0 (Avocent 1.13.8) alone: it checks the CRC of
the header, the kernel and the root file system, it has a "Firmware Recovery Option" menu ("TFTP Server IP Address",
"Bypass Firmware Recovery"), its default address is 192.168.0.120 and its TFTP server 192.168.0.100 (netmask
255.255.255.0), console at 115200 baud. Whether and when it falls back by itself, and which files it asks for, is not known
here. To be ready for it: the serial console of the iDRAC6 on the board (see docs/hardware.md), a TFTP server with Dell's
`firmimg.d6` at that address, and no other machine with those addresses on the wire.

A board whose iDRAC6 does not start at all still runs as a server; a replacement SD card/eMMC image is not covered here.

## Settings

One state, four boots: Dell 2.92, ours, Dell 2.92, ours. Changed on Dell's: SSH and web time-outs, SNMP community,
block count, DNS domain, e-mail destination, alert over LAN, a third user with password, an RSA SSH key. Changed
on ours: both time-outs, community, block window, RAC name, a second e-mail destination, a fourth user, Telnet on then
off.

- `racadm getconfig` of every group gives the same text before and after each change of firmware, but for one time stamp.
- Root, and users made on either firmware, log in with their password on the web on both; SSH with root and the user
  made on Dell's; a wrong password is refused on both. The RSA key made on Dell's works on both, and after the round trip.
- RSA, ECDSA and Ed25519 host keys stay the same. The DSA key is removed by our image (OpenSSH 10 has no DSA) and Dell's
  firmware makes a new one: only a very old client that pinned the DSA key sees a change.
- Console of Dell's firmware after ours against its own first boot: no new error but "Failed to get image info for index"
  and an umount of `/tmp/LCL` (Lifecycle Controller images, absent in the emulator).

What ours leaves on the flash for Dell's firmware: `/flash/data0/etc/random-seed` (512 bytes, mode 600; Dell's ignores it),
`sshd_config` is generated again at each boot by each firmware in its own format, and `moduli` (553 KB) is written again by
Dell's. Directory modes of `/flash/data0/aim` and `config` read 0777 after the second boot, on Dell's firmware as on ours, where
the first boot of Dell's showed 0755 (JFFS2 shows the mode stored at creation after the next mount). Nothing was found that Dell's firmware cannot read.

## Before and after

- Export the settings, note user names and the network settings, check the SHA-256 of both files.
- After returning: log in with the web and SSH, check the version page, the users and the network page.
- If the web login does not answer, try `ssh` and `racadm getsysinfo` before any reset; `racadm racreset` resets the iDRAC.

## First trial on a real iDRAC6 (R710, 2026-12-04)

Image c86b25b5..., installed with Dell's update page on a server kept for tests, "Preserve Configuration" checked.

- U-Boot accepts and starts it. Upload 3 min 20 s, writing 4 min; SSH answers after 116 s, again 116 s after `racreset`.
- Settings read by racadm: the same, but for power capacity values (490 W before, 501 W after; not explained, they stay 501 W after the
  way back) and `cfgRhostsSyslogEnable`, which holds an uninitialised number with Dell's firmware too.
- OpenSSH 10.6 with a current client's defaults; web login, six languages, help, search, two settings changed and restored,
  69 of 69 pages, Dell's pages; sensors, power cycle, hard reset, off and on; readings polled over the network by an outside monitoring system go on.
- Port 5900: TLS 1.2 AES256-GCM; 1079 DVC messages recorded, decoded by `relay-dev picture` without error; NumLock sent, LED answered.
  `viewer.jnlp` needs `@ST1=` on this firmware.
- Way 2 (Rollback button, from our image): U-Boot starts Dell's firmware, SSH after about 208 s, settings the same as before the trial.

Not tried: way 1 on the real machine, 3, 4, 5, virtual media, IPMI over LAN, remote RACADM, serial over LAN, SNMP, WS-MAN.
