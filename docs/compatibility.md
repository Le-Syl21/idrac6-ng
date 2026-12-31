<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/compatibility.md)

# Compatibility

What works in which browser and which other client, tested on the emulator (`docs/qemu.md`), never on a
machine in service. Last run: 2026-12-05, firmware 2.95 (this tree).

Cells: **works**; **works, with a step** (the step is given); **fails** (with the exact error); **not tested**
(with the reason). "Not reachable in QEMU" means the emulator has no part for it: no server behind the BMC
(no video, nothing on the USB side to read a virtual drive or receive a key), no vFlash card Dell's firmware
accepts.

## Browsers

| Feature | Chromium (Linux) | Firefox (Linux) | Chrome / Edge (Windows) | Firefox (Windows) |
|---|---|---|---|---|
| Login, local user | works | works | not tested | not tested |
| Login, Active Directory user | works | works | not tested | not tested |
| Single sign-on (Kerberos, Negotiate) | works, with a step: `AuthServerAllowlist` | works, with a step: `network.negotiate-auth.trusted-uris` | not tested (setting known, see below) | not tested (setting known) |
| Console: session through the relay | works | works, with a step: accept the certificate once on the relay port (see Steps; the test browser ignores certificate errors, so the step itself was not exercised) | not tested | not tested |
| Console: video decode, keyboard, mouse, touch, screenshot, film, reconnection (recorded session) | works (321 checks) | works (337 checks) | not tested | not tested |
| Console: video, keyboard and mouse on a server | works on a real R710 (2026-12-05): POST, BIOS setup, DOS, GRUB and Linux text consoles, typed in through the page | not reachable in QEMU; not tried on the R710 | not reachable in QEMU | not tested | not tested |
| Virtual media: ISO as CD/DVD | works (attach, detach); on a real R710 the server booted Tiny Core Linux 16.2 from it (2026-12-05) | works (attach, detach) | not tested | not tested |
| Virtual media: disk image as floppy | works (attach, detach); on a real R710 the server booted Caldera DR-DOS 7.03 from it (BIOS boot mode) | works (attach, detach) | not tested | not tested |
| Virtual media: disk image as USB storage | works (attach, detach); on a real R710 the server booted Ventoy 1.1.19 from it | works (attach, detach) | not tested | not tested |
| Virtual media: read-write overlay, "Save changed copy" | not reachable in QEMU (no host writes to the drive) | not reachable in QEMU | not tested | not tested |
| Upload: directory CA certificate | works | works | not tested | not tested |
| Upload: Kerberos keytab | works | works | not tested | not tested |
| Firmware update page | not tested (it would flash the emulator; Dell's page does the upload) | not tested | not tested | not tested |
| vFlash upload, download | not reachable in QEMU (the emulated SD card is refused by Dell's firmware) | not reachable in QEMU | not tested | not tested |

Windows was not tested: no Windows machine was available for this run. Nothing above is a guess for Windows; the single sign-on settings below are the
documented ones.

Safari was not tested either. A user [reports](https://github.com/Le-Syl21/idrac6-ng/issues/1#issuecomment-8239805893) that the firmware "works
great" from a Mac with Safari, on an R610, without saying which of the features above were used.

### Steps

- **Firefox, console certificate.** Firefox keeps certificate exceptions per port: accepting the iDRAC's
  certificate for the pages (443) does not cover the relay port (5901 by default). When the socket fails twice,
  the console page says so and links to `https://IDRAC:5901/`: accept the certificate there, come back, the
  console connects by itself. Chrome and Edge take the exception for the host, so no step. With a certificate
  signed by a CA the browser trusts, no step anywhere.
- **Single sign-on**: the browser must be allowed to send its Kerberos ticket to the iDRAC, by name (an address
  never works). Settings per browser and system: docs/active-directory.md, "Browsers".

### How it was run

- `webui/test/compat.sh NODE_MODULES idrac6-pkg` (Chromium and Firefox, Playwright 1.49): login (local and
  directory user), console session, virtual media attach of an ISO, a floppy image and the same image as USB
  storage, the two uploads of the Active Directory page. Env: `AD_USER`/`AD_PW`, `UP` (a directory with
  `adca.pem` and `kt.keytab`). Virtual media must not be "Detach" in the settings (the emulator's state had
  it detached; the page says so: "No free virtual drive of this kind: virtual media is detached in the settings").
- `webui/test/sso.sh`: single sign-on (docs/active-directory.md), 13/13.
- `console/test/run.sh NODE_MODULES OUT chromium|firefox`: the console page on a recorded session (docs/console.md).

## Thick clients

Programs other than a browser, against the same emulator (`5900` forwarded to the guest's avct_server with
`packages/fwd.py 5900:8900`). The emulator has no server behind it, so "KVM" means: logs in, opens the video
channel, shows "No signal"; "virtual media" means: the iDRAC accepts the mapping (no host reads it).

| Client | OS | KVM | Virtual media, image | Virtual media, physical device | Licence | Tested with our firmware |
|---|---|---|---|---|---|---|
| Dell Java viewer (`avctKVM.jar` + `avctKVMIO`/`avctVM` natives, from the 2.92 rootfs) | Linux, Windows, macOS (natives for each) | works with Java 8 (Temurin 8): logs in (`User login response: 0`), video channel up, "No Signal". Java 21: logs in, then `NoSuchMethodError: java.awt.Window.getPeer()` (removed in Java 9); TLS also needs the `jdk.tls.disabledAlgorithms` list emptied | in the program (menu Virtual Media); not tried (GUI only) | CD drives and floppy drives, by Dell's description; not tried | Dell's; our firmware still serves the 16 jars at `/software/` (kept for thick clients; the ActiveX `.cab` are removed) | yes, KVM only, from the files of the rootfs (study copy, not committed) |
| Dell vmcli (OpenManage DRAC tools, `vmcli -r HOST -u USER -p PW -c IMAGE_OR_DEVICE`) | Linux, Windows | none | yes, by Dell's description | yes (CD/DVD, floppy, USB device), by Dell's description | Dell's | not tested by us: not among the files we have |
| skylord123/idrac6-rs 0.1.1 (`idrac6`) | Linux, Windows, macOS | fails as published: `downloading viewer.jnlp returned HTTP 401` (it asks `viewer.jnlp(HOST@0@idrac@ms)` without `@ST1=`, which firmware 2.92 requires, see below). With `@ST1=` added (a local copy, a few lines, not kept): logs in, video channel connected, resolution 0x0 | same 401 as published; with `@ST1=`: `idrac6 mount emu fd.img` maps it ("Mapped /tmp/fd.img as Floppy", iDRAC drives CD/DVD and USB free) and unmaps on Enter | fails: `idrac6 mount emu /dev/loop0` says `opening /dev/loop0: disk image is too small` (it takes the size from the file's metadata, 0 for a block device); its README lists physical drives as not supported | MIT | yes |
| Informatic/idrac-kvmclient | any with Python 3 | fails: `SSLEOFError [SSL: UNEXPECTED_EOF_WHILE_READING]` when it opens the video port. It reimplements JViewer ("iDRACView", the AMI console of other Dell controllers): it expects a token and ports that our `viewer.jnlp` (Avocent's, `kmport`/`vport`/`user`/`passwd`/`apcp`) does not have, and the protocol differs | none | none | MIT | yes (with the jnlp's one-time user token as its token, 5900 for both ports) |
| DomiStyle/docker-idrac6 | Linux container (noVNC on 5800, VNC on 5900) | Dell's Java viewer under Java 8 in a container, so as the first row; it downloads `avctKVM.jar` and the natives from `https://IDRAC/software/`, which our firmware keeps for this use. Checked on 2026-12-05 (its master `e54f274`, emulator, image with the jars): the three jars downloaded, then `User login response: 0` | Dell's viewer, `VIRTUAL_MEDIA` automount with xdotool | no | MIT (the jars it downloads are Dell's) | yes, on the emulator (2026-12-05) |
| SeineEloquenz/idrac-6-rs (`idrac6-kvm-serve`, `-web`) | Linux (Nix, OCI images) | VNC bridge and web console over APCP; asks `viewer.jnlp` with `@ST1=` (so not hit by the 401 of the next section), on HTTPS port 443 only (fixed in its code) | none (its README: no virtual media) | none | none stated in the repository | no (document only) |

### `viewer.jnlp` and `@ST1=`

Firmware 2.92 answers 401 to `viewer.jnlp(HOST@0@title@ms)` and 200 to `viewer.jnlp(HOST@0@title@ms@ST1=..)`,
with the session cookie and the `ST2` header in both cases: checked on Dell's own 2.92 image in the emulator
(2026-12-05) as on ours, so it is Dell's handler, not a change of ours. Our pages and Dell's both add `@ST1=`; a
client that leaves it out cannot start a console or virtual media on 2.92 with Dell's firmware or ours.

### Not done

- No change in those projects, and nothing reported to them.
- Dell's Java viewer virtual media and Dell's vmcli: not run.
