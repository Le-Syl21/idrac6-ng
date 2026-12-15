<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/build.md)

# Building a firmware image

Needs Docker, the toolchain image `idrac6-tc` and `work/tc` (toolchain/), the user's own Dell firmware unpacked by
`tools/extract.py` in `work/292` (`img/firmimg.d6`, `rootfs/`), and for the tests the QEMU of docs/qemu.md.

    packages/build.sh                                     # fetch, check, build, compare ABIs: work/pkg/out
    packages/run.sh relay.sh                              # the console relay (console/relay), after ossl35.sh: work/pkg/out/relay
    console/build.sh                                      # console/web/codec.wasm
    cd firmware && python3 build.py ../work/292/img/firmimg.d6 ../work/pkg/fw
    ../packages/test.sh work/pkg/fw new                   # three boots in QEMU, about a quarter of an hour
    ../packages/test.sh work/292/img old                  # the same on Dell's
    ../packages/test.sh diff old new
    ../packages/extra.sh                                  # more, on the machine test.sh left running
    NAME=idrac6-pkg ../packages/relaytest.sh               # the relay's port from every side (pages, RACADM, IP range), the media panel's floppy mode, same machine
    ../packages/emu.sh stop
    packages/applets.sh; packages/bbout.sh                # names and output of BusyBox, on a running machine
    python3 firmware/verify.py work/292/img/firmimg.d6 work/pkg/fw/firmimg.d6   # CRCs, identity of the kernel, U-Boot and header, sizes

The same image is also written as `idrac6-ng-X.YY.ZZ.d6` (from `VERSION` in build.py, for example
`idrac6-ng-2.95.02.d6`): that is the file a release publishes, so two builds are never two files named alike.
`racadm fwupdate` by TFTP still wants the name `firmimg.d6`.

Nothing is flashed or sent anywhere: `firmimg.d6` is a file. Dell's files are read from the user's copy and are
not in this repository.

`build.py --only-removal` takes out the ActiveX controls and the Java and ActiveX pages only (the Java jars stay, for thick clients); `--no-NAME` leaves one component as Dell's (ssh busybox
bash openssl zlib xml png curl snmp web relay), to find a culprit; `--overlay DIR` adds files. The web component puts `webui/site` and the console
(`console/web`, without its stand-alone page) under `/public/<hash>/`; the relay component adds
`/usr/local/bin/idrac6-relay` and its start script. Every change to a text file of Dell's is listed in
docs/dell-changes.md, with the one fix of four instructions in Dell's build of Appweb. It stops if the result is larger than the 56 MB partition.

`cramfs.py` reads Dell's image itself (an unpacked tree has lost owners and modes), writes a new one, and reads it
back to compare. `mkfirmimg.py` given Dell's three images gives Dell's `firmimg.d6` back, byte for byte. The same
inputs give the same bytes; the builds under packages/ have a fixed date but were not compared on two machines.

## Sizes

eMMC layout (U-Boot 1.70): kernel 8 MB, root file system 56 MB (58720256 bytes), twice; scratchpad 64 MB; the rest.

| Image | rootfs bytes | free in the partition | firmimg |
|---|---|---|---|
| Dell 2.92 | 52207616 | 6512640 | 56831032 |
| `--only-removal` (when the jars were removed too) | 44597248 | 14123008 | |
| everything but the web interface (`--no-web`) | 48943104 | 9777152 | 53566520 |
| everything, 2026-12-05 (with AD, SSO, and the Java jars kept) | 53952512 | 4767744 | 58575928 |

`/flash/data0` (768 KB): the SSH directory is no longer filled with a 553 KB moduli file at each boot.

| Emulated machine (busy host, rough) | Dell | ours |
|---|---|---|
| factory boot, SSH / HTTPS answer | 155-169 s / 139-197 s | 93-137 s / 108-161 s |
| second boot | 60 / 81 s | 55-74 / 64-87 s |
| third boot | 54 / 77 s | 51-67 / 65-84 s |
| free / buffers / cached, of 109180 kB | 2456 / 22640 / 59652 kB | 3360 / 21456 / 60068 kB |
| processes | 169-171 | 170-171 |

## The web interface in the image

`build.py` puts `webui/site` in `/public/<8 hex of a hash of its files>/index.htm`, one of the few places appweb serves
without a session, as Dell's login page is; the hash makes browsers drop an old copy (appweb sends no cache headers).
`langpack/*.gz`, made from the user's own firmware (docs/languages.md), goes beside it. Dell's `start.html` (`/` redirects
there) leads to it instead of `/login.html`; the smart card branch goes to our `sclogin.html` notice; after a single sign-on
(done by the iDRAC's web server) Dell's frame hands the session to it (docs/active-directory.md, Single sign-on). Every
Dell page stays at its own name: `https://IDRAC/login.html` is Dell's interface, with its firmware update page. The
HTML5 console of this project needs a listener that is not in the image: its links lead to a page that says so and to
Dell's interface. CSP is in a meta tag, SVG is added to appweb's MIME types, nothing new listens.

Checked in QEMU with Chromium 131 (normal validation apart from the certificate): wrong password, login, 69 of 69 pages
without an error message, six languages with their help, search to a setting, two settings changed and put back, logout,
`/data` then answers 401; Dell's `login.html`, login, frames, and the `fwupdate.html` page with its file field and Rollback
button. One console error in ours, without effect: `js/own/fr.js` does not exist (404), French being built in. On a busy
host a static file takes 0.4-0.8 s (index 0.6 s, help of a language 0.8 s), Dell's `login.html` 0.7 s.

## What QEMU does not prove

Real flash and eMMC, U-Boot's acceptance of the image and its fallback to the previous one, I2C sensors, IPMI
(nothing answers behind fullfw), video and USB, NCSI and bonding, telnet and serial logins through Dell's kept
BusyBox, Active Directory/LDAP, WS-MAN, e-mail, vFlash and remote file shares, timing and entropy of the real
SoC. `racadm getsysinfo` can hang for 90 s soon after a boot on Dell's firmware as on ours (no IPMI): test.sh
tries three times and says which attempt answered. snmpd starts with the new libraries, but answered no request
in the bench, on Dell's firmware either: SNMP replies are not proved.
