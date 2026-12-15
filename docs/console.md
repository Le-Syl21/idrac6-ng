<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/console.md)

# HTML5 console

`console/`: the page that replaces the Java client, its decoders, the relay that runs on the iDRAC, and a
replayer to work on the page without an iDRAC.

- `codec/`: Rust, no dependency. DVC (0x81, 0x82, 0x83, 0x8A) and ASPEED (0x86), message framing.
  From idrac6-rs (MIT), cross-checked with idrac6-modern (MIT): `console/LICENSES/`.
  Feature `encode`: encoders for the tests.
- `web/`: static files, no framework, no external resource. `codec.wasm` is built, not committed.
  `console.js` (`mountConsole`) builds the console in any element: the stand-alone page (`index.html`,
  `app.js`, for the replayer) or page `#/console` of the web pages (`webui`). `media.js`: virtual media. An ISO is a CD/DVD. For a disk image, two buttons, Floppy and USB storage, show Dell's
  "Floppy emulation" (vmFloppyEmul, `opts.floppy`, read by the web pages each time the console page is shown). The
  other one, pressed, is written at Attach, before anything is attached, with the request of Dell's vkvmconfig.html
  (every field of its form, the others as just read, `opts.setFloppy`), then read again; the image is attached only
  once the iDRAC's drive list offers that type (4 floppy, 1 USB disk, as the emulator shows; a new media session after 10 s). A failure is said and
  nothing is attached. The buttons are disabled while the disk is attached and for a user without the right to
  configure the iDRAC.
  `i18n.js`: the texts in the six languages of the web pages.
- `relay/`: `idrac6-relay`, C, OpenSSL 3.5 static; runs on the iDRAC (`packages/relay.sh`, ARM926 OABI)
  and on a PC (`relay/build-host.sh`, with `--target HOST`).
- `relay-dev/`: replayer, on 127.0.0.1 only.
- `test/`: the page in a real browser (Playwright).

## Run

```sh
console/build.sh                                  # in Docker; builds outside the repository
B=~/.cache/claude-work/i6c-target/relay-dev
$B gen /tmp/i6rec                                 # dvc.i6rec, aspeed.i6rec, reference pictures
$B serve /tmp/i6rec/dvc.i6rec --web console/web   # http://127.0.0.1:8606/
console/test/run.sh NODE_MODULES OUT_DIR [chromium|firefox|webkit]
```

Rust checks, in a `rust` container: `cargo clippy --workspace --all-targets -- -D warnings` and
`cargo test --workspace` (the workspace turns `encode` on; `codec` alone needs `--features encode`).

## Recording file

`I6REC001` (8 bytes), then for each message: time in ms (u64), length (u32), the bytes as received
on the video channel, 8-byte header included. Little endian. A file cut in the middle of a message
is read up to there. `serve --until MS` stops early, `--speed X` changes the pace.

## Where the WebSocket is, and why

On its own port, **5901** unless set otherwise (see "Its port" below), served by `idrac6-relay`, a small C program
started after appweb (`/etc/sysapps_script/S_7650_idrac6_relay.sh`, called from `postinit.sh` and `postinit_adv.sh`).
One process listens on `[::]:PORT` (0.0.0.0 without IPv6); each connection is a forked child (about 4 at a time, `--max`).

- **Not through appweb on 443.** appweb 2.4.2 is Dell's build: its handlers are closed C++, and a WebSocket
  needs the socket for the whole session. Putting a front in place of appweb on 443 would make every request
  come from 127.0.0.1: Dell's IP range filter and IP blocking would see one client, and the secure-cookie
  and virtual-host traps of appweb (docs/packages.md) come back.
- **TLS**: TLS 1.2 or 1.3, ECDHE only (`ECDHE+CHACHA20:ECDHE+AESGCM`), security level 2 (1 if the
  certificate's key is weaker). No DHE, so not the "dh key too small" of appweb. The certificate and key are
  appweb's (`/etc/certs/host.cert`, `host.key`), read again for each connection: a new certificate applies
  without a restart, and a browser that accepted it for the web pages accepts it here (Chrome). Firefox keeps
  exceptions per port: when the socket does not open twice in a row, the page links to `https://HOST:PORT/`,
  which the relay answers with a short page; accept there, come back.
- **Authorisation** without a new secret: the page asks appweb for `viewer.jnlp(HOST@0@title@ms@ST1=...)`
  with the session cookie and ST2, exactly as Dell's pages start the Java client, and sends the two one-time
  tokens it contains as its first text message. The relay logs in to avct_server with them: avct_server
  decides, as for Java. The relay also checks that `Origin` names the host of `Host`.
- **avct_server stays**, on 127.0.0.1:5900 (port read with `aim_config_get_int rp_int_apcp_port` for each
  connection), with its TLS (`SECLEVEL=0` on that side only: it is Dell's OpenSSL).
- **Not Rust**: the kernel (2.6.23) has `CONFIG_AEABI` off, Rust's armv5te targets are EABI.
- **Memory**: one process listening, one per page; see "Measures" below.

## Its port

A setting of ours, not of Dell's: "Remote port (WebSocket client)" on Console/Media > Configuration, beside Dell's
console port, which our pages now call "Remote port (thick client)". Default 5901.

- **Stored** in `/flash/data0/idrac6/relay-port` (one line, the number), on the flash partition that keeps the
  settings over reboots and firmware updates; Dell's programs do not read it. Read by the relay at start and when told.
- **Written by the relay**, never by appweb: the configuration page opens `wss://HOST:PORT/ws` with the subprotocol
  `idrac6-config.v1` and sends `{"t":"port","port":N}`. The browser sends appweb's session cookie with it (cookies
  go to every port of a host). The relay asks appweb, on 127.0.0.1, for `/userpriv.jsesp` (a page of Dell's that
  prints the rights of the session that asks) with that cookie only; it goes on only if the answer is 200 with
  `CAN_LOGIN = true` and `CAN_CFG_IDRAC = true` ("Configure the iDRAC"). Otherwise `{"t":"port","error":"rights"}`.
  No session, an expired one, or a user without that right: refused (proved in QEMU, read-only user included).
  Other answers: `dell` (one of Dell's ports), `busy` (cannot listen there), `range`, `write`; then
  `{"t":"port","ok":true,"port":N}`, the file is written (aside, then renamed, synced), and the listening process
  gets SIGHUP and listens on the new port. Connections already open stay.
- **Dell's ports never taken**: web HTTP and HTTPS, SSH, Telnet, console, remote syslog (`--dell-ports-cmd`, read
  with `aim_config_get_int`). If the port set is one of them or cannot be listened on (RACADM, which knows nothing of
  ours, may set SSH to it), the relay listens on the next free one, logs it, and the pages show the port in use and a
  warning. Every 15 s it reads Dell's ports again: a Dell port set to the relay's makes it move, and it comes back
  when its port is free again.
- **The service that lost the race**: when RACADM sets a Dell port to the relay's, Dell restarts that service at
  once, while the relay still holds the port, and it fails (seen with SSH: sshd was not running). When the relay
  leaves the port it runs `S_7650_idrac6_relay.sh moved PORT`, which starts that service again with Dell's own
  script (`S_7020_sshd.sh`, `S_7015_telnetd_app.sh`, `S_7600_appweb.sh` or `S_4000_RemotePresence.sh` with
  `restart`) if nothing listens on the port. SSH was back on the new port within about 20 s in QEMU.
- **The port in use** is written to `/tmp/idrac6-relay.json` (`{"port":A,"configured":C}`), which appweb serves as
  `/public/relay.json` (a link in the image). Our pages read it before each console or media connection and on the
  two console pages. Dell's pages read it too: `functions.js` adds it to the list that `ChkUniquePort` compares, so
  services.html, vkvmconfig.html and remoteSyslog.html refuse a port equal to it with their usual "Please enter
  unique port numbers." (and ldapmgmt.html, which puts the LDAP server's port in the same list). When the file
  cannot be read (relay stopped), Dell's pages check their own ports only.
- **Our pages** check the new port against the six ports of Dell's before sending; remote syslog's port is
  checked against the relay's too. Dell's other ports stay read-only in our pages (as before), so they cannot be
  set to it from there.

## Checks before TLS

For each connection, before TLS, the relay reads (`--policy-cmd`) `vkvm_bool_enabled`,
`firewall_bool_net_block_enabled`, `firewall_str_net_block_addr` and `firewall_str_net_block_mask`:

- the virtual console disabled in Dell's settings: every connection closed, the setting's too;
- Dell's IP range filter on: a client outside it is closed (loopback allowed, IPv6 clients that are not IPv4-mapped
  closed). Dell applies the filter with iptables on every port, the relay's included (`os` inserts
  `iptables -I INPUT 2 -s ! ADDR/MASK -j DROP`); the relay's check holds when those rules are lost (proved in QEMU
  with the rules flushed);
- the settings cannot be read: closed.

## WebSocket

`wss://HOST:PORT/ws` (`ws:` with `--plain`, loopback only), subprotocol `idrac6-console.v1`,
`idrac6-media.v1` or `idrac6-config.v1` (the port setting, above). First message from the page, text: `{"t":"login","user":TOKEN,"passwd":TOKEN}`
(console, from viewer.jnlp) or `{"t":"login","user":..,"password":..}` (media, credentials that the console
session gave, message 08). `GET /` answers a page that says the certificate is accepted.

### Relay to page

Binary: bytes of the video channel as received. One message per frame is natural, but the page
reassembles whatever the cuts. Video sent on the command channel (0x86nn) works the same way. The
relay forwards them in order and drops nothing: the codecs work on the previous picture.

Text: one JSON object, unknown `t` ignored.

| `t` | Other fields | Meaning |
|---|---|---|
| `hello` | `v`: 1, `name` | First message. The name goes into the title. |
| `leds` | `num`, `caps`, `scroll` (booleans) | Server keyboard lights. The bit order in 0x8100 differs between idrac6-rs (scroll, num, caps) and idrac6-modern (num, caps, scroll, inferred): the relay decides. |
| `view_only` | `on` | Input is refused (login flags 5 and 6). |
| `power` | `state` (1 on; 0 off, seen on an R710; 2 off in idrac6-rs) or `error` | 0x8430/0x8432/0x8431, and the answer to an action. |
| `vm` | `user`, `password` | Virtual media credentials (0x8434), after message 08. |
| `share` | `id`, `user` | Another user asks to share (0x8401); `id: -1` when the request is withdrawn. |
| `end` | `reason`, `retry` | About to close. `retry: false`: the page does not reconnect by itself. Reasons: `admin`, `reboot`, `local`, `upgrade`, `last`, `exclusive`, `idle` (0x8301, 1 to 7), `login`, `busy`, `denied`, `error`. |

Nothing comes for "no signal" and the like: that is video message 0x85, which the decoder reads.

### Page to relay

Binary, big endian, first byte = kind. The fields are those of the iDRAC's messages.

| Bytes | Becomes |
|---|---|
| `01 down usage16` | 0x0200 (the iDRAC's byte is 0 for a press, 1 for a release) |
| `02 buttons x16 y16 wheel8` | 0x0201, video pixels; left 1, right 2, middle 4; wheel signed, +1 away from the user |
| `03 buttons dx16 dy16 wheel8` | 0x0209, signed |
| `04 on` | 0x0208 focus |
| `05` | 0x0301 screen refresh |
| `06` | Release every key (reserved; the page releases keys one by one) |
| `07` | 0x0202 mouse origin, before relative moves |
| `08` | Ask for the virtual media credentials (answer: text `vm`) |
| `09 action` | 0x0424 power: 1 on, 2 off, 3 cycle, 4 reset, 5 graceful shutdown (the page asks first) |
| `0A answer id16` | 0x0413 answer to a sharing request: 1 refuse, 2 share, 3 view only |

View-only sessions: the relay drops input and power messages.

### Virtual media WebSocket

One binary message = one AVMP packet (vendor/idrac6-rs/docs/virtual-media.md), both ways. The relay opens
channel 2 (anonymous TLS when virtual media encryption is on), logs in, then only checks the framing and the
types the page may send (512, 528, 529, 544, 768, 1024, 1040, 1056; 1 MiB at most) and sends heartbeats.
The page (`media.js`) does the rest: drive list, CD (2048-byte blocks, TOC) or disk (geometry from the FAT
boot sector or the MBR, ported from idrac6-rs), reads from the `File` with `slice()`, writes of a read-write
disk kept in the page and saved as a new file on demand. Detach asks first and releases the drive.

### What the relay does

- Check `Origin` against its own host, and the session: the page sends no credentials.
- When a WebSocket closes, release every key and button it left down.
- Send the Video Acks itself, after the bytes were written to the WebSocket, so that a slow browser
  slows the iDRAC down. Answer 0x84 (video enable, area, scale), 0x8201 (refresh), and keep alive.
- Accept only the messages above, at their exact length (64 bytes at most per WebSocket message).
- Pings the page every 20 s, closes after 60 s of silence; a keep-alive to avct_server every 10 s.
- Reads video only while less than 1 MiB waits for the browser.
- The files of the page are served by appweb, from `/public/<hash>/console/`, with the policy in the page
  (`script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self' wss://*:*`: the port is a setting).

## Changes to Dell's files

The console's: `index.html` (a `html5Console` function), `vkvm.html` and `sysSummary.jsesp` (their Launch calls
open our page), `functions.js` (the relay's port in the check of unique ports), `postinit.sh` and `postinit_adv.sh`
(start the relay), and the cipher list of `appweb.conf.template`. Exact texts, and every other change of the image, in docs/dell-changes.md.
`viewer.jnlp` itself is unchanged (the tokens come from it); no user name is passed from Dell's pages.

## Limits chosen

Pictures above 2048 in either direction, messages above 15000 bytes: refused. 4 MiB queued without
an end of frame, for each codec. A bad message is skipped and the page asks for a full picture; a
bad length ends the connection and it starts again. A trap in the WebAssembly restarts the worker.

Text mode (0x87 to 0x89) is not decoded, the page says so. The original was never seen sending it.

## Keyboard

Keys go by position (`KeyboardEvent.code`), so the server's layout applies. Repeats are left to the
server. All keys are released when the screen or the window loses the focus. Ctrl + Alt + Shift held
together gives the keyboard back to the page (no keyboard trap). Keyboard Lock is asked for in full
screen, where the browser has it.

One setting in the tool bar, the server's keyboard layout, gives the legends of the on-screen keyboard and what
"Type text" presses. 46 layouts (US, UK, international, Dvorak, Colemak, French AZERTY and its Windows and AFNOR
forms, BÉPO, Ergo-L, Belgian, Swiss, German, Nordic, Spanish, Portuguese and Brazilian ABNT2, Italian, Central and
Eastern European, Turkish, Greek, Cyrillic, Hebrew): `console/web/layouts.js`, generated by `console/tools/layouts.py`
from xkeyboard-config through libxkbcommon, so nothing is typed by hand. Windows agrees on letters, digits and
punctuation; a few AltGr extras exist only on Linux. Dead keys are followed: a character they make (â, ñ, ů…) is
typed as dead key then letter. Caps Lock at the server is not compensated, the page warns.

When the relay's port refuses the socket twice (Firefox keeps a certificate exception per port), the page stops
trying and shows a button that opens the relay's page; that page tells the console (`postMessage`, allowed by the hash
of its one script), which connects at once. Coming back to the tab tries once more too.
