<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/web-forms.md)

# What the original forms send

`web-forms.csv`: one row per write of `webui/site/js/sets.js`, with the page that sends it, the field, the value and
its limits. 2.92, 2026-12-03. Limits are those of the page itself; what the iDRAC checks was not looked into.

## Method

- Reading the HTML and scripts of the pages in `usr/local/www`.
- In the emulator, Dell's own pages in Chromium (Playwright), normal login with the lab account: change the fields,
  Apply, record the request, open the page again and compare its form, put the first values back, compare again.
  Chromium cannot do the TLS of the iDRAC: its requests were handed, one at a time, to a Node client with old settings.

The old pages run unchanged in a current Chromium.

## Common rules

- `POST /data?set=name:value,name:value,...`: everything in the URL, empty body, `Content-Type:
  application/x-www-form-urlencoded`, the ST2 header and the session cookie. Answer `<root><status>ok</status></root>`.
  Then the page does its usual get.
- Apply sends every field of the page, changed or not, in the order of the page's list. Greyed fields are sent too,
  with the value shown. Fields only displayed are not.
- Text: backslash first, then a backslash before each of `: , ( ) = & ?`, then `encodeURIComponent`. A backslash is
  thus doubled. Checkbox: 1 or 0. List: value of the option, empty if none. Radio: value, empty if none.
- Function forms (`PutWorkNotes`, `serverCSR`, and the body of `/chuser`) use another escaping: backslash doubled, then each of
  `@ ( ) , : ? = & # + backtick { } | ; < >` and space becomes `@0` and two hexadecimal digits; `encodeURIComponent` on top, except `/chuser`.
- Numbers may be typed in decimal or `0x` hexadecimal and are sent as typed (the page converts only to check, except
  `xGLServerPort`). Ports also accept a leading 0 as octal.
- Pages with a port read `kvmPort`, `webHTTPPort`, `webHTTPSPort`, `sshPort`, `telnetPort`, `remoteSyslogPort` and refuse two
  equal ones. They only send those they have a field for. `xGLServerPort` is left out of this check in practice.
- Printable ASCII: 33 to 126, with or without space. IPv4: first octet 1 to 223 but not 127, last octet 1 to 254.

## Special cases

- **Network**: everything at once, so a change of host name sends the addresses again. `totalSharedLOMs` (first of the list) is not
  sent. `scEnabled` is sent back, as by the serial and services pages.
- **Smart card**: unless the user cancels the confirmation, `ipmiLAN:0,racSerialEnabled:0` is added, even when the list is on
  Disabled (no confirmation then): any Apply of this page switches both off.
- **Serial**: the page also submits its form natively (it reloads itself) just before sending the set.
- **SNMP traps**: `lpefdest.html` sends the community then the four IPv4 and four IPv6 pairs, address first, then the flag.
  `platTrapDest.html` sends one pair. IPv4 is not escaped, IPv6 is. The test numbers IPv6 destinations 5 to 8.
- **E-mail**: server, then flag, address, description of each of the four.
- **Platform events**: `setAllPEFalerts:n,setPEF(number,action,alert,...)`, every event in one call, commas not escaped. Action codes in
  the CSV are not the values of the radio buttons.
- **Power budget**: off is `pbtEnabled:0,` with a trailing comma, without the threshold.
- **Console**: `kvmPort` comes twice in the request (page list and port check list), same value. Changing the attach state first reads the page again for `vfkEnable`.
- **Directory**: one switch, `LDAPEnableMode`, for three pages; nothing sends `xLDAPEnableMode`. The AD page sends all its
  fields in one request; names without a form element (the 40 domains, the three radio pairs, and `ad_certificate`, which
  is displayed only) come out with the next domain of the list, or empty; `ad_certificate:` is therefore sent empty, and the radio pairs
  are repeated with their value at the end. Domains are not escaped. The LDAP page sends eight requests, one after the other: server, filter, the five
  group names, then the rest.
- **User**: not a set: `POST /chuser`, value in the body. The password field is always there, empty when unchanged.
- **SSH keys**: `user_sshkey_rmv_idx` always goes with `user_sshkey_rmv`, unknown to sets.js.
- **vFlash**: several names together, the action last (`vfkEmptPartCreate:1`, `vfkPartFormat:1`); masks for attach,
  detach and write protection, a plain number for delete. Answers carry `vfkLibStatus`; long jobs are followed with `vfkJobId(n)`.
- **CSR**: a navigation, so a GET, on `/bindata?set=serverCSR(...)`, answered with the file. Tests of the directories end with `/textdata?set=addiag(...)`.
- **Uploads**: multipart form to an `.esp` address with the ST1 token as a query, answer in a hidden frame.
- **Firmware**: a sequence of `fwUpdateState`, `fwUpdate` or `fwRollback`, see the CSV.

## Results

275 names: 216 observed in QEMU, 58 from the page source, 1 that no page sends (`xLDAPEnableMode`). The first 100 were
seen on 2026-12-03 (63 changed and read back, 2 on the identify page, which reads nothing back, 35 sent with their current value
only); the others on 2026-12-04, sent from our pages and read back on our pages and with `racadm getconfig` in the guest (the
CSV says which were only sent with their current value). `ad_certificate`, in the Active Directory request without a value, is
ignored by the iDRAC: the certificate stayed.
Written numbers in hexadecimal are read back in decimal (`0x384` as 900). All reads agreed with what was sent, with one
exception: `bootonceEnabled:1` read 0 after the first console change, 1 after the second.

After the first Apply of the console page (4 sessions to 2, local video off, floppy emulation and boot once on) the web server
dropped connections for about a minute and came back, slow at first; a change of the encryption and plug-in settings did not. Cause not looked into.

## Differences with sets.js

- `ADExtendedSchemaEnabled`: 1 or 2, not 1 or 0. `LDAPEnableMode` replaces `xLDAPEnableMode`, never sent.
- `psRedundancyPolicySet`: 1, 2, 4 or 8. `resetEntity`: 1 or 2. `remoteFileshrAction`: 1 or 0. The three SRV switches: 0 or 1.
- `vfkPartAttach`, `Detach`, `ReadOnly`, `ReadWrite`: bit masks. `user_sshkey_rmv_idx` is the user, the keys are in `user_sshkey_rmv`, missing.
- `fwUpdateState`: the pages send 0, 2, 3, 4, 6. `firstBootDevice` also above 16 (vFlash).
- `scEnabled`: 0, 1 or 2. `serverCSR`: seven arguments, on /bindata. `upload:vflashdownload` and it are GET requests.
- `ADGroupNPriv`, `xGLGroupNPriv`: decimal sums, not text. `snmpCommunity`: at most 18, `pm_str_email_server_address`: at most 50.
- `IdentifyTimeout`: 0 to 255. `setPEF` and `setAllPEFalerts` go together. `xGLServer` is a list with escaped commas.

## Not verified

Not submitted in QEMU: the network page (the interface may restart; addresses, DNS, VLAN, NIC), IPMI over LAN and its key,
the remote file share (no share), vFlash (the emulated card is not supported, write-protected and full: partitions, image
upload and download), the power supply policy (no power supplies in the emulator), the power threshold (limits 0), firmware
update and rollback (made on Dell's page, never in an emulator). The iDRAC reset was run with the `reset` step of `qemu.sh` (back after 71 s).
The effect of a setting was not looked into, only what its page reads back (and racadm). One firmware, one account, English
pages; no directory server, so the directory tests end in failures, and no mail server.
