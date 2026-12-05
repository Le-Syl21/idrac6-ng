<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/active-directory.md)

# Active Directory login

Checked on 2026-12-04 with firmware 2.95 (`work/pkg/fw7`), in QEMU and on a test R710, against a
throwaway Samba 4.22 domain controller (realm `LAB.TEST`, users `alice` in group `idrac-admins` and `bob` in
`idrac-readers`). Standard schema; the extended schema was not tried. Single sign-on (Kerberos, the browser's
Negotiate) was checked on 2026-12-05 in QEMU only: see "Single sign-on" below.

**Result: Active Directory login works as in Dell's firmware.** Web and SSH, user@domain and domain\user, role
groups and their privileges, LDAPS on 636 and the global catalog on 3269 with certificate validation, TLS 1.2.

## What does the work

Dell's PAM module `/lib/security/pam_ldap_manager.so` (class `AVCT_LDAP_Client`), first in `/etc/pam.d/webgui`
and `/etc/pam.d/sshd`, before `pam_local_manager.so`. Neither the module nor its libraries are changed by us:
Dell's OpenLDAP 2.4 (`libldap`, `liblber`), cyrus-sasl 2.1.23 and Heimdal stay (`docs/packages.md`, "Left").
What is ours on that path: OpenSSL 1.0.2u instead of 1.0.2h (same SONAME), OpenSSH 10 (sshd calls the same PAM
stack), and the web pages (`admgmt`, `adsummary`, `adtest`, `dirservice`, the login page's domain field).

The module binds as the user (`user@domain`, simple bind over LDAPS) to the domain controller on 636, then
searches the user's groups in the global catalog on 3269, and gives the privileges of the role groups that match
(group name and group domain). It does not use 389 or 3268 for a login; the test page tries them too (as
"unencrypted" connections) and reports them failed when closed, which does not fail the test.

## Settings used

Standard schema, from our `admgmt` wizard (what it sends: `webui/test/qemu.mjs`, step `adlogin`):

| Setting | Value |
|---|---|
| Active Directory | enabled (`LDAPEnableMode:2`), single sign-on off |
| User domain name | `lab.test` |
| Domain controllers | addresses given (SRV lookup off): the DC's IP address |
| Schema | standard (`ADExtendedSchemaEnabled:2`) |
| Global catalogs | addresses given (SRV lookup off): the same IP address |
| Role group 1 | `idrac-admins`, domain `lab.test`, Administrator (511) |
| Role group 2 | `idrac-readers`, domain `lab.test`, Read only (1) |
| Certificate validation | off, then on with the DC's CA uploaded |

The same with racadm: `cfgActiveDirectory` (`cfgADEnable`, `cfgADType` 2, `cfgADDomainController1`,
`cfgADGlobalCatalog1`, `cfgADCertValidationEnable`) and `cfgStandardSchema -i N` (`cfgSSADRoleGroupName`,
`cfgSSADRoleGroupDomain`, `cfgSSADRoleGroupPrivilege` 0x1ff or 0x1).

## Results

| Check | QEMU | test R710 |
|---|---|---|
| Test page (`addiag`), alice: ping, DC 1 SSL, GC 1 SSL, authentication, authorization, all privileges | passed | passed |
| Test page, bob: authorized, privileges "Login" only | passed | passed |
| Test page, wrong password: authentication failed, `Invalid credentials ... data 52e` | yes | yes |
| Certificate validation on, the DC's CA uploaded | passed | passed |
| Web login `alice@lab.test`, `ALICE@LAB.TEST`, `lab.test\alice`, `lab.test/alice`, user + domain field | yes | `alice@lab.test`, `lab.test\alice`: yes |
| Web login `LAB\alice` (NetBIOS name), `alice` alone (even with the user domain list set) | refused | refused |
| bob changes a setting | refused: `Insufficient privileges.` | refused |
| Wrong password, user unknown, `Administrator` (in no role group) | refused | wrong password: refused |
| SSH `alice@lab.test`: racadm | yes | yes |
| SSH `bob@lab.test`: `racadm getractime` yes, `racadm config` "Insufficient user privileges" | yes | yes |
| SSH wrong password | refused | refused |
| Local root, web and SSH, while AD is on | yes | yes |
| Samba limited to TLS 1.2 only (`tls priority = NORMAL:-VERS-ALL:+VERS-TLS1.2`) | works | works |

The OpenSSL 1.0.2u client of the iDRAC talks TLS 1.2 with a current Samba; nothing older is needed on the
directory's side.

## Things to know

- **The DC's certificate must name the address configured in the iDRAC.** With validation on, OpenLDAP checks the
  configured DC/GC address against the certificate: with IP addresses, the certificate needs them as IP
  subjectAltNames (Samba's self-made certificate names only `DC1.lab.test`, so it fails). And the iDRAC's clock
  must be inside the validity of the CA and of the DC's certificate: the iDRAC refuses to upload a CA "not yet
  valid" (`errorX509CertNotYetValid`). In QEMU the clock starts at 1970, so the lab CA and certificate are made
  valid from 1970-01-01.
- **NetBIOS domain names are not accepted** (`LAB\alice`): the domain must be the DNS name (`lab.test\alice` or
  `alice@lab.test`). The user domain list only fills the login page's choices; a bare `alice` is refused.
- **SSH with a wrong directory password closes the connection** instead of saying "Permission denied": Dell's
  `pam_auth_status` lets the auth stage pass and the account stage refuses ("Access denied for user ... by PAM
  account configuration" in `sshd -d`), and sshd then disconnects. The login is refused either way; for a local
  user with a wrong password the message is the usual "Permission denied".
- Current OpenSSH clients refuse a backslash in the user name ("remote username contains invalid characters"):
  use `alice@lab.test` for SSH.
- **The test page keeps an old result for the certificate.** Once it has passed certificate validation, it still
  reports "Passed" after the CA is replaced by a wrong one, until the iDRAC restarts; logins use the new CA at
  once (web and SSH refused), and a wrong CA in place from the start makes the test fail as it should
  (`certificate verify failed (unable to get local issuer certificate)`). Once, earlier in the same QEMU boot
  where a wrong CA was uploaded after a passed test, web logins were accepted too (SSH refused); four later tries
  did not show it again. The test runs inside appweb, which keeps OpenLDAP's TLS context; Dell's module and
  OpenLDAP are unchanged, so this is very probably Dell's behaviour; not compared with Dell's image.
- Our pages first did not know the privileges of a directory user (they read them from the local user list) and
  offered every button. They now read the session's privileges from Dell's `index.html`, as Dell's pages do
  (`docs/webui.md`, Privileges): bob sees the controls greyed and no Apply. A set the iDRAC refuses shows its message
  ("The iDRAC refused the request: Insufficient privileges."); before, its `errorMsg` element made the page believe
  the server was out of step and stop.

## Running the test

QEMU needs a DC reachable from the guest. `qemu/up.sh` and `packages/emu.sh` pass `GUESTFWD` (more options of the
second NIC) to QEMU, for example guest address 192.168.0.50 to a DC running in the emulator container's network
namespace:

    GUESTFWD="guestfwd=tcp:192.168.0.50:636-cmd:socat STDIO TCP:127.0.0.1:636,guestfwd=tcp:192.168.0.50:3269-cmd:socat STDIO TCP:127.0.0.1:3269" \
      packages/emu.sh work/pkg/fw7 work/state-pkg/fw7 idrac6-pkg
    docker run -d --name DC --network container:idrac6-pkg --cap-add SYS_ADMIN ...   # a Samba AD DC

guestfwd forwards TCP only: no DNS (so SRV lookup off and addresses given) and no ping. The test page pings the
DC first and stops when that fails; for it, ping was redirected in the guest, until its next boot, to the
gateway 192.168.0.2 (a copy of `/bin` with a `ping` script, bind-mounted over `/bin`). Logins do not ping.
A DC container that shares the emulator's network namespace must be started again after the emulator container
is recreated.

Then the browser step, which configures AD from our pages, runs the test page for both users, logs in as each,
checks a wrong password and leaves AD disabled:

    AD_DOMAIN=lab.test AD_DC=192.168.0.50 AD_ADMIN='alice:PASSWORD' AD_READER='bob:PASSWORD' \
      [UP=DIR AD_CA=/up/ca.pem] webui/test/qemu.sh NODE_MODULES idrac6-pkg adlogin

QEMU, 2026-12-04: 32/32 with certificate validation on, 31/31 without.

On the test R710 the DC was a copy of the lab DC, published on the server's LAN address on 636 and 3269 only, with a
packet filter in its own network namespace that let in the R710's address alone (Docker's published ports do not go
through the host's firewall). The checks were made by a small client that keeps the rules of
`webui/tools/realproxy.py` (POST only, one request at a time 1.5 s apart, each answer checked, log out), but with
sets: the same set as our page's, the CA upload, the test page, the logins. There 389 and 3268 were silently dropped: the test
page waits about 3 minutes for each before it goes on (6.5 minutes per test); refusing them, or opening them, keeps it short. At the end AD was set back to its
previous values (disabled); the lab CA stays uploaded, unused.

## Single sign-on

Checked on 2026-12-05 in QEMU only (images `work/pkg/fw9`, `fw10`, then the 2.95 image of this commit), same Samba DC.
The test R710 was not touched.

**Result: single sign-on works in Chromium and Firefox, with the ticket in a FILE: or KCM: cache, into our pages,
with the user's role groups.** It is Dell's, server side; it never needed Internet Explorer.

### How Dell's firmware does it

Nothing in Dell's pages: the web server's authentication handler (`libavctAuth.so`, `AVCTAuthHandlerHandler::doSSOLogin`)
does it when `cfgADSSOEnable` is 1. A request without a session for `/` or `/index.html` gets `301 /ssologin.html`;
`/ssologin.html` answers `401 WWW-Authenticate: Negotiate` (its body is Dell's AD login form). A browser allowed to
send its ticket for that host sends `Authorization: Negotiate <SPNEGO token>`; `pam_ldap_manager.so` accepts it with the
keytab `/etc/certs/krb_keytab` (`gss_accept_sec_context`, user `alice@LAB.TEST`), then, for the role groups, gets a
ticket of its own from the keytab (`krb5_get_init_creds_keytab`) and binds to the DC with SASL GSSAPI
(`sso_ldap_bind`, service `ldap/<DC name>`). Success: `302 /index.html?ST1=..,ST2=..` with the session cookie, Dell's
frame. Failure: `/login.html?ErrorMsg=Single Sign-On failed...  Try normal login.` Dell's `start.html` and
`ssologin.html` have no browser checks for this; `ssoerror.html` (an IE plug-in "Web Login Enablement Control") is not on
this path. The smart card page (`sclogin.html`, ActiveX) signs a GSS token of the same kind (`data/sclogin`, field
`signature`), which this firmware no longer carries.

### What our firmware adds

Three lines in Dell's pages (`firmware/build.py`, `sso()` and `launch()`):

- Dell's frame `index.html`, when it is opened at the top with a session and not from Dell's own `/login.html`, hands
  its session to our pages as its console links do: `index.htm#/sso?ST1=..&ST2=..`. Our pages take the tokens (they
  leave the address at once), read the user's name from Dell's `title.html` (`var Username`), the privileges from
  `index.html` (`docs/webui.md`, Privileges), and show the home page. Dell's `/login.html` still leads to Dell's pages
  (the way to the firmware update).
- `ssologin.html` (seen only when the browser sends no ticket) and `login.html?ErrorMsg=Single Sign-On...` lead to our
  login page, which says "Single sign-on failed. Log in with a user name and password." (Dell's login page shows its
  message, then itself again after 10 s.)
- Our `sclogin.html` notice now says that a Windows smart card logon gives a Kerberos ticket, so single sign-on lets
  that user in, with smart card logon off on the iDRAC (Dell's start page sends to `sclogin.html` while it is on).

### Setting it up

On the directory:

- A user account for the iDRAC (here `idrac-http`, password never expires) with the SPN `HTTP/<iDRAC FQDN>` and the
  same UPN (`HTTP/idrac.lab.test@LAB.TEST`): the iDRAC logs in with it from the keytab. On Windows that is what
  `ktpass -princ HTTP/idrac.lab.test@LAB.TEST -mapuser LAB\idrac-http -crypto AES256-SHA1 -ptype KRB5_NT_PRINCIPAL
  -pass * -out idrac.keytab` sets (not tried here: no Windows DC).
- AES for that account (`msDS-SupportedEncryptionTypes` = 24, "This account supports Kerberos AES 256 bit
  encryption"). Without it Samba gave an RC4 service ticket, and an AES-only keytab failed with "Key table entry not
  found" (`-1765328203`).
- A keytab with **one** key: the upload refuses a keytab with several (`errorKrbkeytabValidationFailed`); one AES256
  key (89 bytes) or one RC4 key was accepted. Samba: `samba-tool domain exportkeytab k --principal=HTTP/...`, then
  `ktutil` (`rkt k`, `delent` the others, `wkt k1`).

On the iDRAC (Active Directory page, or racadm): Active Directory on (standard schema and role groups as for password
logins), the keytab uploaded (step 1 of the wizard), single sign-on on (`cfgADSSOEnable 1`), its DNS name and domain
making the FQDN of the SPN (`cfgDNSRacName`, `cfgDNSDomainName`), DNS servers that know the domain (the KDC is found
with DNS, the DC's name for `ldap/<name>` by its address), and a clock within 5 minutes of the DC's (Kerberos). The
test page shows "Keytab file exists / is valid" and "Getting a ticket (TGT) from the server".

### Browsers

The iDRAC must be opened by the FQDN of its SPN (`https://idrac.lab.test/`), never by its address. The browser sends a
ticket only to hosts it is told to trust:

| Browser | Setting |
|---|---|
| Firefox (Linux, Windows) | `about:config` `network.negotiate-auth.trusted-uris` = `.lab.test` (or `policies.json` `"Authentication": {"SPNEGO": [".lab.test"]}`); tested on Linux |
| Chromium, Chrome (Linux) | policy `AuthServerAllowlist` = `*.lab.test` (`/etc/chromium/policies/managed/*.json`, `/etc/opt/chrome/policies/managed/*.json`) or `--auth-server-allowlist='*.lab.test'`; tested with the flag |
| Edge, Chrome (Windows) | the iDRAC in the "Local intranet" zone (Internet Options, or the GPO "Site to Zone Assignment List", value 1), or the policy `AuthServerAllowlist` (`HKLM\SOFTWARE\Policies\Microsoft\Edge`, `...\Google\Chrome`); not tested here |

On Linux the ticket comes from the cache that `kinit` or SSSD fills: `KCM:` (SSSD's `sssd_kcm`, the default of an
AD-joined desktop with SSSD) and `FILE:` were both tested; the browsers use the default cache of the user's Kerberos
library. On Windows the logon ticket is used (SSPI). Without the setting, Chromium does not answer the 401 and the page
ends on our login page with the failure message.

Smart card: a Windows smart card logon, or `kinit -X X509_user_identity=PKCS11:...` (PKINIT) on Linux, gives a normal
ticket, so the same flow should work; not tested (no card, no PKINIT on the lab DC).

### The lab

guestfwd gives the guest TCP only, and no DNS for `lab.test`. Things that are lab-only, until the guest's next boot
unless said:

- `/etc/krb5.conf` in the guest: `[realms] LAB.TEST = { kdc = tcp/192.168.0.50:88 }` (without it, "unable to reach any
  KDC"); the clock set with `date -u -s` (the emulator starts in 1970);
- `192.168.0.50 dc1.lab.test` in the guest's `/etc/hosts` (on its flash): the SASL bind asks for `ldap/<name of the DC
  address>` (a first line `kerberos.lab.test` there gave "Server (ldap/kerberos.lab.test@LAB.TEST) unknown");
- the KDC sees the guest's requests from 127.0.0.1 (socat) while Heimdal 1.2.1 in the iDRAC puts its own address in
  its AS-REQ: Samba's KDC refused them ("Request from wrong address", error 38) until `[kdc] check-ticket-addresses =
  false` in the DC's `/etc/krb5.conf`. Not needed without NAT between the iDRAC and the DC.

Client: the test image `webui/test/sso/Dockerfile` (the Playwright image with `krb5-user` and `sssd-kcm`), in the
emulator's network namespace, `127.0.0.1 idrac.lab.test` in its hosts file, `webui/test/sso/krb5.conf`.

    SSO_USERS='alice@LAB.TEST:Administrator:PASSWORD;bob@LAB.TEST:Read only:PASSWORD;carol@LAB.TEST:failed:PASSWORD' \
      webui/test/sso.sh NODE_MODULES idrac6-pkg

The `adlogin` step of `qemu.sh` ends with Active Directory and single sign-on off: turn both on again
(`cfgADEnable 1`, `cfgADSSOEnable 1`) before `sso.sh`, or every case waits for nothing. The directory test page's
"Ping directory server" needs an answer to ICMP, which guestfwd (TCP only) does not give: in the lab the guest's
`ping` was pointed at the slirp gateway until the next boot.

QEMU, 2026-12-05: 13/13, again on the final image 5205d9e1 (alice Administrator and bob Read only in both browsers; carol, in no role group, refused with
the message; KCM: in both browsers; a browser not allowed and no ticket: the message; Dell's `/login.html` stays in
Dell's pages). Chromium twice refused an answer of the iDRAC's web server to `/` (`ERR_INVALID_RESPONSE`) in about 40
loads; the test loads once more and says so.

