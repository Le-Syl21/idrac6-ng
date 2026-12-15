<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/webui.md)

# HTML5 web pages

`webui/`: the pages of the iDRAC6 2.92 web interface written again in standard HTML, CSS and JS
modules. Same tree, tabs, sections, fields and reads as the original, own code, wording and drawings.
No framework, no build, no external resource, no inline script. The ordinary settings can be changed.

- `site/js/pages.js`: every page as data (place, reads, sections, fields, formats, conditions, write).
- `site/js/sets.js`: the writes of the original pages: name, page, format. A short copy of `web-forms.csv`.
- `site/js/forms.js`: the pages that can be changed: fields in the order that is sent, escaping, checks, greying,
  confirmations. `formview.js`: the form on the screen. Any other control is disabled.
- `site/js/api.js`: the only requests: login, get, set, logout, console preview, log export links, and the console tokens
  (GET `viewer.jnlp(HOST@0@idrac@ms@ST1=..)`, as Dell's pages; ST1 is kept from the login answer).
- `site/js/render.js` draws pages, `custom.js` the few drawings that are not fields, `fmt.js` the values,
  `xml.js` the parsing, `fr.js` our French texts (the English texts are the keys), `own/` our texts in the other languages.
- `langs.js`, `langbar.js`, `help.js`: languages and help, see `languages.md`. `search.js`: search of a setting.
- The virtual console is `console/web`, expected at `console/` beside the site, mounted in page `#/console` (under
  Console/Media) by `app.js`, kept while the language changes, closed on another page (asked first if virtual media is
  attached). Dell's pages hand their session over with `#/console?ST1=..&ST2=..`; the tokens leave the address at once.
  After a single sign-on Dell's frame does the same with `#/sso?ST1=..&ST2=..` (the user's name then comes from Dell's
  `title.html`), and a failed one ends at `#/sso-failed` (docs/active-directory.md, Single sign-on).
  The console has its own texts in the six languages (`console/web/i18n.js`).
- `relayport.js`: the console relay's port, read from `/public/relay.json` before each connection, and its setting,
  sent to the relay itself (docs/console.md, "Its port"). Row "Remote port (WebSocket client)" (`custom.js`
  `relayPort`) beside Dell's console port ("Remote port (thick client)") on the console summary (port in use, warning
  when it moved) and on the configuration page (the setting, its own Save button, checked against Dell's six ports;
  the user needs "Configure the iDRAC").

## Requests

POST /data/login, POST /data?get=names with an empty body, GET /data/logout, GET /csvdata?get= for the
two logs, GET /capconsole/scapture0.png for the preview, GET /public/relay.json (a static file of the relay). One at a time. Never GET on /data?get.
`send()` refuses anything else. If the first name of the request is not in the answer, or an answer takes
over 5 minutes, nothing more is sent. Never give up sooner: the answer would come to the next request. A request of a
page that was left is dropped if it was not sent yet. Names that may legitimately answer nothing are asked behind `fwVersion`.
Automatic refreshes carry `idracAutoRefresh: 1`, as on the original pages, and do not prolong the session.

Names change each other's answer: `user` after another name is not answered, `user` first is (so a witness goes in
a request of its own).

The inventory is made on demand: `GetInv` empty, then `GetInvConfig` (it starts `hwinvapp` in the background on the
iDRAC, files in its /tmp, so again after a reset), then `GetInv` when `Cfg_flag` is set or after a pause of 5, 10, 20,
30 s, for 10 minutes at most; Stop, Retry, and the end of the page or session stop it.

The answers are not always valid XML: unescaped `&` and `<`, control characters and a nested root are
repaired; HTML and doctypes are refused.

## Writes

`POST /data?set=name:value,...`, empty body, as the original pages (`web-forms.md`). Only names of `forms.js`, only the
characters that the escaping leaves. Sent once, never again by the page; the answer must be `status` ok, an answer with other
elements stops everything. Then the gets of the page, and the values that differ from what was sent are said (the name only for
a secret). An answer that is lost: "may have been saved or not", Apply off until a refresh.

Pages with Apply: services, serial, terminal, sol, soladv, seladvopt, networkadv, network (IPMI group), remotesyslog, lpefdest,
lpefemail, listpef, vkvmconfig, firstboot, powerbudget, identify, vflash (enable), vflashcreate, vflashformat, vflashmanage,
powersupplies, powercontrol, smartcard, dirservice, sshview, worknotes, users (`POST /chuser`). All the fields of the page are
sent, the greyed and the locked ones with the value that was read; a locked one can only be read (addresses, ports of the web,
SSH, Telnet and console, TLS level, IP range). If a name was not answered, or a locked list holds a value that the original page
does not offer, nothing is sent. Every control is enabled only for the privilege that the original page asks for.

Wizards (generic LDAP, Active Directory): what is typed goes from step to step; Next checks the step as the original page does;
Finish, on the last step only, checks the whole form, lists the errors of the other steps, then sends. The Active Directory schema
chooses the last steps (`when` of a step). LDAP sends eight requests, Active Directory one, in the order of the original pages
(web-forms.md).

Uploads: the multipart form of the original page, to `/upload/upload.esp?ST1=` or `/upload/sshkey_upload.esp?ST1=`, with its
hidden fields (`caller`, `pageCode`, `pageId`, `pageName`, `index`, then `userId` where the page has it) and the file; at most
1 MB, never `firmwareUpdate`. The answer must be `status` ok without `statusMessage`; a code is said in words. User certificate,
user CA certificate, SSH keys (four, each a file or a pasted text; the four file parts are always sent, empty without a file, as
the browser does), server certificate (then the empty `data?set=` of the original page, whose answer is checked too), directory
CA certificate and Kerberos keytab (sent alone from step 1 of the wizards: `upload.esp` only reads files).

Directory tests: `data?set=addiag(user,password,0)`, the answer shown as the results table and the log of the original page;
Save as asks `GET /textdata?set=addiag(user,password,1 or 2)` and saves the text. The user is encoded as each page does
(`escape()` with the first backslash doubled for Active Directory, `encodeURIComponent` with ( ) encoded for LDAP).

Firmware (since 2.95 Build 02): the page sends what Dell's `fwupdate.html` sends, in its order. Update: `get=fwSemStatus,fwUpdateState`,
the image as the one part `firmwareUpdate` of `POST /fwupload/fwupload.esp?ST1=` (its answer `status` ok, `receivedBytes` at least
the size of the file), `set=fwUpdateState:2`, `get=spfwInfo` (1: an iDRAC firmware, then its version `spfwVer`), then after the
confirmation `set=fwUpdate:1` (0 without "Preserve configuration") and `set=fwUpdateState:4` (the first answers `firmwareUpdateStatus` 1 and already starts the writing on a real R710), and every 2 s
`get=fwProgress,fwUpdate,firmwareIntStatus` until 100 % or status 7; failures 8, 9, 10, 12, 13 are shown. Rollback: `get=fwSemStatus` (Dell's page first
sends an empty `POST /fwupload/fwupload.esp` without token, which the iDRAC answers with a redirect to its login page: not
sent here), `get=fwVersion,rollBackfwVersion` ("Not Available": nothing to go back to),
`set=fwUpdateState:3`, then `set=fwRollback:1,fwUpdateState:4`, whose answer has `firmwareRollBackStatus` 1. A file that is not
firmware, a Cancel, leaving the page or the end of the writing give the lock back with `POST /data/fwCancel`. A page opened while
an image is being written (state 4 or 6) follows its progress; another state left over is set back to 0, as Dell's page does.
`api.js` lets only these requests through: one part, a `.d6` of at most 64 MB, the session's token. Dell's pages are still in
the image (`/login.html`), and their update page with them.

Not done: the vFlash image upload (`/vfkupload/vfkupload.vfk`, up to 4 GB, followed by a job) and the partition download
(`GET /vfkdownload/LABEL.iso`): the emulated card is not supported, write-protected and full, so neither can be shown to work.

Actions (`actions` in forms.js, a button that sends one request of its own, then the page is read again): remote file share
Connect (user, password, image, `remoteFileshrAction:1`) and Disconnect (asked first; then `remoteFileshrDisconnectStatus` is
read every 2 s while it is 1, 60 s at most), vFlash Initialise (asked first, only when the card is enabled). Create empty
partition and Format send the fields of the original page followed by the action (`vfkEmptPartCreate:1`, `vfkPartFormat:1`,
Format asked first); `vfkLibStatus` other than 0 is shown as a refusal. None of these was tried on a real card or share.

Confirmation, Cancel by default: web server or SSH off, Telnet, SNMP or IPMI over LAN on, console off, vFlash session cut, any
change of the network page (the interface may restart).

Stricter than the original: an empty timeout is refused; detaching the virtual media while a remote share may be connected is
refused (the original cuts the share first). Wider: a hexadecimal syslog port (a script error stops the original page there).

`serve.py` takes sets on fixtures (in memory) and, with `--proxy --writes`, towards the emulator, for the names of `SETTABLE`.
Without `--writes`, and behind `realproxy.py` always, a set is refused: the page says that nothing was sent.

In QEMU (2026-12-04, `webui/test/qemu.sh`) every other write was made from these pages and read back on our pages and with
`racadm getconfig` in the guest, then restored: the actions, users, smart card, directory switch, both wizards, traps, the
directory tests, the uploads (certificates of a user shown again, SSH keys shown then removed, server certificate refused when
it does not answer the CSR and served by the web server when it does, CA certificate, keytab good and bad), the CSR.
With a Samba domain controller (step `adlogin`, `docs/active-directory.md`): the Active Directory wizard, the test page with real
directory users, their logins and privileges. A set the iDRAC refuses (`<status>error</status><errorMsg>`, a directory user without
the right) is shown as the iDRAC's refusal, not as a server out of step.

In QEMU (2026-12-03) the 16 pages: changed, applied, read back, restored by these pages, nothing left different. Each request
is the one that the original page builds for the same change, captured in that page without being sent: identical, but network
(whose changed list kept its value there) and the syslog port (`0x602`, not possible in the original).
The end of connections after an Apply of the console page was not seen again. Not tried in QEMU: web server or SSH off, IPMI over
LAN on, attach state, vFlash boot device, power cap of a real range.

## Privileges

The session's privileges are read where Dell's pages read them: Dell's frame page `index.html` (ESP, kept in the image)
writes `CAN_LOGIN ... CAN_EXE_DIAGS = true;` from `session[...]` into its script, and every Dell page asks `top.CAN_*`.
After the login the pages GET `/index.html?ST1=` once and read those lines as text (bits of Dell's `userpriv.jsesp`: 1 login,
2 configure the iDRAC, 4 configure users, 8 clear logs, 16 server control, 32 virtual console, 64 virtual media, 128 test
alerts, 256 diagnostics). That works for local and directory users alike. If the page cannot be read (`realproxy.py` refuses
it), the user's line in `user` is used, then nothing (everything offered; the iDRAC refuses what is not allowed, and its
`errorMsg` is shown).

What each privilege gates follows Dell's pages: where Dell disables the controls (`if (!top.CAN_CFG_IDRAC) ... disabled =
true`) they are greyed; where Dell's server leaves a button out (`<% if (session["configureDRAC"] == 1) %>` around Apply, Clear
log, the sessions' Terminate) it is left out; what Dell's tree and tab bar leave out stays out: the virtual console (32),
firmware update (2), the diagnostics console (256), the "Virtual console and virtual media" page without 32 nor 64
(`lsnb.html`), the console and media tables of the console configuration (`vkvmconfig.html`). The numbers of the users are
links only with 4 (`userlist.html`). Test buttons of the alerts need 128, power 16, the vFlash pages 64.

Checked by `test/ui.mjs` on fixtures (user `reader`, Login only, not in the list of users) and by the `rights` step of
`test/qemu.sh` in QEMU: root, an Active Directory administrator and reader, a local Operator and a local user with Login and
Clear logs.

Browsers: `test/compat.sh` runs login, console, virtual media and uploads in Chromium and Firefox on the emulator;
results and other clients in docs/compatibility.md.

## Differences with the original

- Not reproduced: vFlash image upload and partition download (see Writes).
- The Active Directory user domains are a text field, one per line, instead of a list with Add, Edit and Delete; the same checks.
- Wizard role groups are steps of their own after the group table, not pages opened from it; a group step is checked by Next
  only when one of its fields was changed (the original checks the group whose page was opened).
- Secrets that the iDRAC answers in clear (`ipmiKey`, `snmpCommunity`, `snmpCommunityServices`, `xGLBindPwd`) are
  password fields with a Show button, masked again at every drawing, not filled in by the browser, never stored.
- No logo. Without the language packs: English and French, no help.
- The list of Active Directory domains is written into the login page by the iDRAC: here a text field.
- Rights come from Dell's `index.html` (see Privileges); without it, from the user's line in `user` (a directory user then sees every tab).
- The nodes LCD, power monitoring and removable media are always in the tree (the original decides in the server).
- The name of the last crash picture is only in the server-side page: not shown.
- `vmStart`, `captureFile` (Java start files) and the CSR download are raw answers through /data and
  break the order of the answers: left out. The `KMC` names likewise.
- The graph is an SVG with a table.

## Waiting

Nothing for 300 ms, then a bar under the tabs; the first load of a page shows the shape of its tables; a refresh keeps
the old values, dimmed. Ring (SVG) on empty areas, in the refresh button and at login. The inventory shows what is
being done, the attempt and the time. One status text, not repeated by automatic refreshes; reduced motion and forced
colours are handled.

## Header

The logo and the title lead to the system summary. The theme is one button that goes light, dark, then the
system's choice (sun, moon, half-filled circle); its tooltip and `aria-label` say what is shown and what a click does.
The choice is kept in the browser.

## Search

Field in the header (a button below 1000 px), `/` or Ctrl+K outside of fields. Combobox with a list: arrows, Enter, Escape
(list, then field), count in a status text. `search.js` builds the index at the first letter typed, from `pages.js` and the
labels of the drawings (`LABELS` in `custom.js`, the same constants as the drawings): tabs, pages, sections, fields, columns,
choices, buttons, data names (`snmpCommunity`). No request, and no value is ever in it. A page is left out when the tree does
not show it (right, Express).

Words in any order, in the current language and in English, without case or accents; beginnings of words first, then
parts (Japanese and Chinese: parts). At least one word has to be in the label, a data name or a synonym; the others may be in
the path. `SYNONYMS`: a short list by page id or English label. Controls come before values that are only read. 60 at most.
Help pages: own group, by their titles, which are in `langpack/index.json.gz`, so nothing is loaded for it.

A choice goes through `location.hash` as any link; on the page that is open nothing is read again. `View.drawn` gives the
element of each part of the definition: `locate()` finds the row, scrolls, gives it the focus and marks it for 3 seconds.
Wizards open at their step. Pages of one user lead to the list ("Choose a user first."). A row that is not drawn (its `show`,
a right, an empty inventory): the section, or the title, and "This setting is not shown on this machine.".

## Running and checking

    python3 webui/tools/serve.py                # fixtures, http://127.0.0.1:8610/, demo / demo
    python3 webui/tools/serve.py --proxy 8443   # inside the container of the emulator; --writes: also the sets
    node webui/tools/coverage.mjs               # original pages, gets and sets against ours
    node webui/tools/names.mjs >names        # names of the pages, for:
    python3 webui/tools/realproxy.py ACCESS names OUTDIR   # a real iDRAC, reads only, http://127.0.0.1:8611/
    python3 -B webui/test/realproxy.py       # its rules, with a false iDRAC
    webui/test/run.sh NODE_MODULES [SHOTS]      # browser test (Playwright container)

`coverage.mjs` needs `work/webapi.json` (`tools/webapi_inventory.py`) and a Node that reads `.js` as modules:
22.7 or later. `test/live.mjs` reads all the pages from the emulator through the proxy. `fixtures/demo.json` is synthetic.

Every language of the packs is tested when `work/langpack` is there; `PACKS=no webui/test/run.sh ...` goes without. Parts:
`TESTS="index search ui sets"`.

`realproxy.py` sends the login, the logout and gets of the list, one at a time 1.5 s apart, each followed by a witness
alone (`fwVersion` and `pwState` in turn), and stops for good on the first wrong witness or status.

On a real R510 in service (2026-12-03): all the 69 pages have been read and compared with the raw answers, the last ones
sslview, usercertview, usercaview, sshview, sessions, and the Active Directory and LDAP pages with `ad_certificate`. That
certificate, the user and CA certificates and the SSH keys were empty there: their filled form is not verified on hardware.
Not asked: the diagnostics commands, the console preview, the log exports and the read buttons (`fwProgress`, `fwUpdate`,
`rollBackfwVersion`, `remoteFileshrDisconnectStatus`). `IdentifyEnable`, `IdentifyTimeout`, `fwSemStatus`,
`remoteFileshrUser` and `remoteFileshrPwd` are answered by nothing; `spfwVer` is left-over memory when `spfwInfo` is 0.

## Demo

`docs/demo/` is a static demo of these pages and of the console, served by GitHub Pages (the "Try the demo" button of the
site). `python3 webui/tools/build_demo.py` makes it from `site/`, `console/web/` and `webui/demo/`; run it again after a change
of any of them and commit its output. The firmware build never takes `webui/demo/`.

- `demo/backend.js` answers the requests of `api.js` in the browser from `fixtures/demo.json`, as `serve.py --fixtures` does
  (login demo / demo, or reader / reader for the right to read only); the copy of `api.js` calls it instead of `fetch`. Writes
  change the answers in memory until the page is reloaded; power and resets change nothing else.
- `demo/console-server.js` is given to the console as its `socket` option (`console.js`): an object that behaves as the WebSocket
  and plays a Debian server in text mode, 80 x 25, with a login, a few commands, a BIOS screen on power on, reset and Ctrl + Alt +
  Del, and no picture when off. The keys come as the console sends them (HID usages); the characters are found with `strokes()` of
  `keys.js` inverted, dead keys included, in the server's layout (the one of "Type text", else the key legends). Its screen goes,
  as JSON, to the demo's `decoder-worker.js` (`demo/screen-worker.js`), which draws it in 720 x 400 with the messages of the real one.
  No virtual media in the demo.
- `demo/demo.js` and `demo.css`: the banner and the filled login. The page carries a policy that only lets it reach its own files.
