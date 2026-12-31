<img src=".github/flags/gb.svg" height="14" alt="GB"> [English](#english) | <img src=".github/flags/fr.svg" height="14" alt="FR"> [Français](#français)

# idrac6-ng

## <a name="english"></a><img src=".github/flags/gb.svg" height="14" alt="GB"> English

**idrac6-ng is a modernised firmware for the Dell iDRAC6 of PowerEdge 11G servers, built on Dell's last firmware,
2.92 (which Dell lists for the R310, R410, R510, R610, R710, T310, T410 and T610).** It calls itself version 2.95 (Build 02).
It has been tried in an emulator and flashed on real servers: three R710 and an R510 of ours, two R610
(reported by [lorddoskias](https://github.com/Le-Syl21/idrac6-ng/issues/1) and
[TylerB260](https://github.com/Le-Syl21/idrac6-ng/issues/1#issuecomment-8239805893)) and an R410 (reported by nelim on Discord).

**Website: [le-syl21.github.io/idrac6-ng](https://le-syl21.github.io/idrac6-ng/)** · **Download:
[latest release](https://github.com/Le-Syl21/idrac6-ng/releases/latest)** (the ready-to-flash `.d6` image) ·
**Discord: [discord.gg/4CFgD3GWME](https://discord.gg/4CFgD3GWME)**

### What it brings

- **No more Java or ActiveX.** The web interface is written again in standard HTML5, CSS and JavaScript, with the
  same tabs, pages and settings as Dell's, in Dell's six languages (English, French, German, Spanish, Japanese,
  Chinese) with their help pages and a search of the settings.
- **An HTML5 virtual console** in a browser tab: video, keyboard, mouse, screenshot, recording, and virtual media
  (an ISO as CD/DVD, a disk image as floppy or USB storage). A small relay on the iDRAC carries it over a TLS
  WebSocket (port 5901 by default, settable). See [docs/console.md](docs/console.md).
- **Open-source components updated**: OpenSSH 10.6p2, OpenSSL 1.0.2u with Debian ELTS patches for Dell's
  programs, BusyBox 1.36.1, bash 5.3 (Dell's was vulnerable to Shellshock), curl 8.23, zlib, libxml2, libpng,
  net-snmp. Details: [docs/packages.md](docs/packages.md).
- **Dell's programs kept unchanged**: hardware management, IPMI, the console server, the web server and its modules,
  racadm, SNMP, WS-MAN, with Dell's settings. Every service of the original stays (Telnet too, off
  by default as in Dell's firmware).
- **Active Directory login** through Dell's own PAM module (web and SSH, `user@domain` and `domain\user`, role
  groups, LDAPS with certificate validation), and **browser single sign-on** (Kerberos, Negotiate), tested in Chromium
  and Firefox: Internet Explorer is no longer needed. See [docs/active-directory.md](docs/active-directory.md).
- **Buttons greyed by privilege**: each control is enabled only for the privilege that Dell's page asks for.
- **Dell's original interface is still there**, whole: the "Original interface" link at the bottom left of our pages (and under the login card) leads to its login page, `https://IDRAC/login.html`. Both can be used side by side.

### Booting from the browser, on a real R710

Virtual media served by the browser itself, through the HTML5 console: no Java, no plug-in. The image files stay on
the computer and the page reads them as the server asks. Taken on 2026-12-05 on a PowerEdge R710 running this
firmware, in Chromium; the text was typed through the console.

<a href="docs/img/boot-floppy-drdos.webp"><img src="docs/img/boot-floppy-drdos.webp" width="49%" alt="Caldera DR-DOS 7.03 booted from the virtual floppy drive"></a>
<a href="docs/img/boot-usb-ventoy.webp"><img src="docs/img/boot-usb-ventoy.webp" width="49%" alt="Ventoy 1.1.19 booted from virtual USB storage"></a>
<a href="docs/img/boot-usb-grub.webp"><img src="docs/img/boot-usb-grub.webp" width="49%" alt="Ventoy's GRUB command line, typed in through the console"></a>
<a href="docs/img/boot-cd-tinycore.webp"><img src="docs/img/boot-cd-tinycore.webp" width="49%" alt="Tiny Core Linux 16.2 booted from the virtual CD/DVD drive"></a>

Floppy image: Caldera DR-DOS 7.03. USB key image: Ventoy 1.1.19, its menu and its GRUB command line. CD image: Tiny
Core Linux 16.2, on the server's own Xeon.

### What changes, component by component

Legend: ✅ Dell's, untouched · ⬆️ upgraded · 🔧 fixed or patched by us · ❌ removed · ➕ added by us.
Full details: [docs/dell-changes.md](docs/dell-changes.md) and [docs/packages.md](docs/packages.md).

| Component | Dell 2.92 | idrac6-ng 2.95 | |
|---|---|---|---|
| Linux kernel | 2.6.23.1 | the same, byte for byte | ✅ |
| U-Boot | 1.2.0 (Avocent 1.13.8) | the same, byte for byte | ✅ |
| Image header | 2.92 build 5 | the same but the version bytes: 2.95 build 2 | 🔧 |
| `/etc/fw_ver` | `2.92.05` | first line `2.95.02` (the build date lines stay Dell's) | 🔧 |
| glibc | 2.3.6 (LinuxThreads) | unchanged | ✅ |
| OpenSSH (sshd, ssh-keygen, ssh, scp, sftp, sftp-server) | 7.4 | 10.6p2, OpenSSL 3.5.10 static inside; Dell's login flow ported | ⬆️ |
| OpenSSH `sshd-session`, `sshd-auth` | none | added (OpenSSH 10) | ➕ |
| `ssh-add`, `ssh-agent`, `ssh-keyscan`, `ssh-keysign`, `ssh-pkcs11-helper`, `etc/ssh/moduli` | present | removed: nothing in the firmware calls them | ❌ |
| `etc/ssh/sshd_config`, `etc/sysapps_script/sshd.startup` | Dell's | replaced by ours, for OpenSSH 10 | 🔧 |
| OpenSSL for Dell's programs (libssl, libcrypto, openssl) | 1.0.2h | 1.0.2u + Debian ELTS (Freexian) patches, same SONAME | ⬆️ |
| BusyBox | 1.8.2 | 1.36.1 + 43 patches of fixes | ⬆️ |
| Dell's BusyBox binary | `bin/busybox` | kept whole as `bin/busybox.dell` for 17 applets (init, getty, login, telnetd, mount, umount, fdisk, arp...) | ✅ |
| bash | 3.2.0 | 5.3.20 | ⬆️ |
| zlib | 1.2.3 | 1.4 | ⬆️ |
| libxml2 | 2.9.0 | 2.9.14 + Debian patches | ⬆️ |
| libpng | 1.2.20 | 1.2.59 | ⬆️ |
| libcurl | 7.17.0 | 8.23.0, patched to send the empty Basic login Dell's CIM client needs | ⬆️ |
| net-snmp core, agent, helpers | 5.4.1 | 5.4.4 | ⬆️ |
| net-snmp `libnetsnmpmibs`, `libnetsnmptrapd`, `snmpd` | Dell code inside | unchanged | ✅ |
| Appweb 2.4.2 (web server) and Dell's modules (`libDataHandler.so`, `libavctAuth.so`...) | Dell's | unchanged | ✅ |
| `libappweb.so.2.4.2` | Dell's build | one fix of 4 ARM instructions in `MprSocket::openServer`: always listen on `::` (IPv4 and IPv6) | 🔧 |
| `appweb.conf.template` | `SSLCipherSuite ${SSL_CIPHER_SUITES}` | DHE (1024-bit group), null, export, low and RC4 ciphers excluded | 🔧 |
| `mime.types` | | `image/svg+xml svg` added | 🔧 |
| Closed programs: `fullfw` (IPMI, UDP 623), `avct_server` (console, 5900), `guiDataServer`, `ipmiextd` | Dell's | unchanged, run as before | ✅ |
| Linux-PAM 0.81.8 and Dell's PAM modules | Dell's | unchanged | ✅ |
| Heimdal 1.2.1, cyrus-sasl 2.1.23, OpenLDAP 2.4.32 (Active Directory login) | Dell's | unchanged | ✅ |
| sfcb 1.2.5, openwsman | Dell's | unchanged | ✅ |
| libsqlite3 3.4.1, libxslt, uriparser, ldns, unzip | Dell's | unchanged | ✅ |
| dhcp6c, nsupdate, portmap, msmtp, sysklogd, tcpdump, ethtool, iptables 1.4.0, e2fsprogs 1.40.7, ifplugd, gdb | Dell's | unchanged | ✅ |
| Dell's web pages (`/login.html`, firmware update and Rollback page...) | Dell's | still in the image, at their own names | ✅ |
| `start.html` | leads to `/login.html` | leads to our web pages | 🔧 |
| `index.html`, `vkvm.html`, `sysSummary.jsesp` | console buttons start Java or ActiveX | console buttons open the HTML5 console in a new tab | 🔧 |
| `index.html`, `ssologin.html`, `login.html` | single sign-on (Kerberos) leads to Dell's pages | it leads to our pages, or to our login page when it fails | 🔧 |
| `functions.js` | | the console relay's port joins the ports checked for conflicts | 🔧 |
| `sclogin.html` (smart card login) | an ActiveX control | a short page saying it is gone | 🔧 |
| `etc/init.d/preinit.sh` | | starts the random seed script | 🔧 |
| `etc/init.d/postinit.sh`, `postinit_adv.sh` | | start the console relay | 🔧 |
| Java jars of `/software/` (16: `avctKVM.jar`, `avctKVMIO*.jar`, `avctVM*.jar`, `avctJPCSC*.jar`, `jpcsc.jar`, 3.07 MB) | Dell's | kept, for thick clients only; our pages do not use them | ✅ |
| ActiveX `.cab` of `/software/` (`AVCT_KVM_VM.cab`, `rac5scl.cab`, `scadplugin.cab`, 4.65 MB, Internet Explorer only) | Dell's | removed | ❌ |
| Pages that only load Java or ActiveX (`viewer.esp`, `activeXViewer.esp`, `rac5vkvm.js`, `winkvm.asp`, `winvkvm.htm`) | Dell's | removed | ❌ |
| HTML5 web interface (`/public/<hash>/`), with language packs made from Dell's firmware | none | added | ➕ |
| HTML5 console (page modules, decoder worker, `codec.wasm`) | none | added | ➕ |
| Console relay `idrac6-relay` (WebSocket over TLS, port 5901) and its start script | none | added | ➕ |
| `I_2000_random_seed.sh` (random seed kept across boots) | none | added | ➕ |

What Dell's dynamically linked programs can never get: TLS 1.3 and ChaCha20 (OpenSSL 1.0.2 has neither). HTTPS on
port 443 stays TLS 1.2 until Dell's web server is replaced. SSH is OpenSSH 10 with current algorithms only: clients
without curve25519 or ECDH P-256 no longer connect.

### Flashing

Use Dell's own firmware update page; nothing else is needed.

1. Download `idrac6-ng-VERSION.d6` (for example `idrac6-ng-2.95.02.d6`) from the [latest release](https://github.com/Le-Syl21/idrac6-ng/releases/latest);
   the update pages take it under this name, `racadm fwupdate` wants it renamed `firmimg.d6`.
   Export your iDRAC settings and keep a copy of Dell's 2.92 firmware (`firmimg.d6`, from Dell's
   `ESM_Firmware_KPCCC_LN32_2.92_A00.BIN`) outside the server.
2. Open `https://IDRAC/login.html` and log in. Remote Access, iDRAC6, Update: choose the `.d6`, Upload.
3. Leave "Preserve Configuration" checked, Next, confirm. Writing takes a few minutes; do not interrupt it.
   The iDRAC resets and comes back with the new firmware. Your settings, users and SSH keys are kept.

From idrac6-ng 2.95 (Build 02) on, our own pages do the same: Update tab, Firmware update. They also show the running and
the standby firmware, and the Rollback switches to the standby one.

On a real R710: upload 3 min 20 s, writing 4 min, SSH answers about 2 minutes after the reset. Flashed from Dell's
2.90 and 2.92 on R710s of both system revisions (I and II) and on an R510 with Westmere processors.

Without a browser, or from an old firmware: [idrac6-tftp-workaround](https://github.com/VaylenGit/idrac6-tftp-workaround)
(one Python script, MIT, by VaylenGit) sends the `.d6` through the same web upload as Dell's page, starts the writing,
waits for the reset and checks the version that comes back. Its author wrote it for early iDRAC6 firmware such as 1.98,
whose TFTP client breaks `racadm fwupdate` after a few megabytes: it is a way to reach Dell's 2.92 first, then ours.

### Going back to Dell's firmware

The iDRAC keeps two firmwares: an update writes the standby one and makes it active, so **Dell's 2.92 stays in the
standby partition** after you install idrac6-ng.

- **Rollback, one click**: on the same Dell page (`https://IDRAC/login.html`, Update), Rollback, Next, confirm. The iDRAC
  switches to the other partition and resets, in seconds. Checked on a real R710: Dell's firmware starts, with the
  same settings.
- After two updates to idrac6-ng in a row, the standby firmware is idrac6-ng too: then flash Dell's `firmimg.d6` with
  the same update page.

Details, the other ways back (racadm, U-Boot recovery) and what was proved: [docs/rollback.md](docs/rollback.md).

### Compatibility

Tested on the emulator and, for flashing, the pages, SSH, Active Directory and rollback, on a real R710; flashing,
the pages and SSH also on two more R710 and an R510. Two users flashed an R610 and report that it works fine
([first](https://github.com/Le-Syl21/idrac6-ng/issues/1), [second](https://github.com/Le-Syl21/idrac6-ng/issues/1#issuecomment-8239805893)); another says the same of an R410 on
Discord.

- **Browsers**: Chromium and Firefox on Linux work for login (local and Active Directory users), single sign-on, the
  console and virtual media. Windows browsers were not tested yet. Safari was not tested by us: a user
  [reports](https://github.com/Le-Syl21/idrac6-ng/issues/1#issuecomment-8239805893) that it works great from a Mac.
- **Firefox and the console**: Firefox keeps certificate exceptions per port, so accept the iDRAC's certificate once
  on the relay port too (`https://IDRAC:5901/`); the console page links to it.
- **Single sign-on**: open the iDRAC by its name, never its address, and allow the browser to send its Kerberos ticket
  to it (settings per browser in [docs/active-directory.md](docs/active-directory.md), "Browsers").

The full matrix, browser by browser and client by client: [docs/compatibility.md](docs/compatibility.md).

### Thick clients and the Java jars

Dell's Java jars stay in `/software/` only for programs that download them from the iDRAC, such as
[DomiStyle/docker-idrac6](https://github.com/DomiStyle/docker-idrac6) (Dell's viewer under Java 8 in a container) or
Dell's viewer started by hand (it needs Java 8). Our pages never use them. Port 5900 (Dell's console server) is
unchanged. Clients tested against this firmware are listed in [docs/compatibility.md](docs/compatibility.md),
"Thick clients".

### Building it yourself

The build starts from your own copy of Dell's 2.92 firmware and changes it; every change checks what it replaces and
stops if the bytes are not the expected ones. Needs Docker; the tests run in QEMU. Steps:
[docs/build.md](docs/build.md). The emulator: [docs/qemu.md](docs/qemu.md).

### Documentation

| | |
|---|---|
| [docs/dell-changes.md](docs/dell-changes.md) | every change to Dell's firmware, exactly |
| [docs/packages.md](docs/packages.md) | the open-source components, versions, patches and checks |
| [docs/rollback.md](docs/rollback.md) | the ways back to Dell's firmware |
| [docs/compatibility.md](docs/compatibility.md) | browsers and other clients, as tested |
| [docs/active-directory.md](docs/active-directory.md) | Active Directory login and single sign-on |
| [docs/console.md](docs/console.md) | the HTML5 console and its relay |
| [docs/webui.md](docs/webui.md) | the HTML5 web pages |
| [docs/build.md](docs/build.md), [docs/qemu.md](docs/qemu.md) | building and testing |

French versions are in [docs/fr/](docs/fr/).

### Help and feedback

Questions, reports, tests on other models: [Discord](https://discord.gg/4CFgD3GWME) or the
[issues](https://github.com/Le-Syl21/idrac6-ng/issues).

### License

MIT for the code and documentation of this repository ([LICENSE](LICENSE)). Dell's firmware, the packages built into
the image and the bundled viewers keep their own licenses.

### Disclaimer

idrac6-ng is not affiliated with, endorsed by or supported by Dell. Dell, iDRAC and PowerEdge are trademarks of Dell
Inc. The image contains Dell's firmware with the changes listed above. **Flashing is at your own risk**: keep Dell's
firmware and your settings at hand, and do not flash a server you cannot afford to lose access to.

---

## <a name="français"></a><img src=".github/flags/fr.svg" height="14" alt="FR"> Français

**idrac6-ng est un firmware modernisé pour l'iDRAC6 de Dell des serveurs PowerEdge de 11e génération, construit sur le
dernier firmware de Dell, le 2.92 (que Dell indique pour les R310, R410, R510, R610, R710, T310, T410 et T610).** Il
porte le numéro de version 2.95 (Build 02). Il a été essayé dans un émulateur et flashé sur de vrais
serveurs : trois R710 et un R510 chez nous, deux R610 (signalés par
[lorddoskias](https://github.com/Le-Syl21/idrac6-ng/issues/1) et [TylerB260](https://github.com/Le-Syl21/idrac6-ng/issues/1#issuecomment-8239805893))
et un R410 (signalé par nelim sur Discord).

**Site : [le-syl21.github.io/idrac6-ng/fr/](https://le-syl21.github.io/idrac6-ng/fr/)** · **Téléchargement :
[dernière version](https://github.com/Le-Syl21/idrac6-ng/releases/latest)** (l'image `.d6` prête à flasher) ·
**Discord : [discord.gg/4CFgD3GWME](https://discord.gg/4CFgD3GWME)**

### Ce qu'il apporte

- **Plus de Java ni d'ActiveX.** L'interface web est réécrite en HTML5, CSS et JavaScript standard, avec les mêmes
  onglets, pages et réglages que celle de Dell, dans les six langues de Dell (anglais, français, allemand, espagnol,
  japonais, chinois), avec leurs pages d'aide et une recherche des réglages.
- **Une console virtuelle HTML5** dans un onglet du navigateur : vidéo, clavier, souris, capture d'écran,
  enregistrement, et médias virtuels (une ISO en CD/DVD, une image disque en disquette ou en stockage USB). Un petit
  relais sur l'iDRAC la transporte par WebSocket TLS (port 5901 par défaut, réglable). Voir
  [docs/fr/console.md](docs/fr/console.md).
- **Composants libres mis à jour** : OpenSSH 10.6p2, OpenSSL 1.0.2u avec les correctifs Debian ELTS pour les
  programmes de Dell, BusyBox 1.36.1, bash 5.3 (celui de Dell était vulnérable à Shellshock), curl 8.23, zlib,
  libxml2, libpng, net-snmp. Détails : [docs/fr/packages.md](docs/fr/packages.md).
- **Les programmes de Dell sont conservés tels quels** : gestion du matériel, IPMI, serveur de console, serveur web et
  ses modules, racadm, SNMP, WS-MAN, avec les réglages de Dell. Chaque service d'origine reste
  (Telnet aussi, désactivé par défaut comme dans le firmware de Dell).
- **Connexion Active Directory** par le module PAM de Dell lui-même (web et SSH, `user@domaine` et `domaine\user`,
  groupes de rôles, LDAPS avec validation du certificat), et **authentification unique dans le navigateur** (Kerberos,
  Negotiate), testée dans Chromium et Firefox : Internet Explorer n'est plus nécessaire. Voir
  [docs/fr/active-directory.md](docs/fr/active-directory.md).
- **Boutons grisés selon les privilèges** : chaque commande n'est active que pour le privilège que demande la page de
  Dell.
- **L'interface d'origine de Dell est toujours là**, entière : le lien « Interface d'origine » en bas à gauche de nos pages (et sous la carte de connexion) mène à sa page de connexion, `https://IDRAC/login.html`. Les deux s'utilisent côte à côte.

### Démarrer depuis le navigateur, sur un vrai R710

Le média virtuel est servi par le navigateur lui-même, par la console HTML5 : ni Java ni module. Les images restent
sur l'ordinateur et la page les lit à la demande du serveur. Captures du 05/12/2026 sur un PowerEdge R710 avec ce
firmware, dans Chromium ; le texte est tapé par la console.

<a href="docs/img/boot-floppy-drdos.webp"><img src="docs/img/boot-floppy-drdos.webp" width="49%" alt="Caldera DR-DOS 7.03 démarré depuis le lecteur de disquette virtuel"></a>
<a href="docs/img/boot-usb-ventoy.webp"><img src="docs/img/boot-usb-ventoy.webp" width="49%" alt="Ventoy 1.1.19 démarré depuis le stockage USB virtuel"></a>
<a href="docs/img/boot-usb-grub.webp"><img src="docs/img/boot-usb-grub.webp" width="49%" alt="La ligne de commande GRUB de Ventoy, tapée par la console"></a>
<a href="docs/img/boot-cd-tinycore.webp"><img src="docs/img/boot-cd-tinycore.webp" width="49%" alt="Tiny Core Linux 16.2 démarré depuis le lecteur CD/DVD virtuel"></a>

Image de disquette : Caldera DR-DOS 7.03. Image de clé USB : Ventoy 1.1.19, son menu et sa ligne de commande GRUB.
Image de CD : Tiny Core Linux 16.2, sur le vrai Xeon du serveur.

### Ce qui change, composant par composant

Légende : ✅ de Dell, intact · ⬆️ mis à jour · 🔧 corrigé ou modifié par nous · ❌ retiré · ➕ ajouté par nous.
Tous les détails : [docs/fr/dell-changes.md](docs/fr/dell-changes.md) et [docs/fr/packages.md](docs/fr/packages.md).

| Composant | Dell 2.92 | idrac6-ng 2.95 | |
|---|---|---|---|
| Noyau Linux | 2.6.23.1 | le même, octet pour octet | ✅ |
| U-Boot | 1.2.0 (Avocent 1.13.8) | le même, octet pour octet | ✅ |
| En-tête de l'image | 2.92 build 5 | le même sauf les octets de version : 2.95 build 2 | 🔧 |
| `/etc/fw_ver` | `2.92.05` | première ligne `2.95.02` (les lignes de date de construction restent celles de Dell) | 🔧 |
| glibc | 2.3.6 (LinuxThreads) | inchangée | ✅ |
| OpenSSH (sshd, ssh-keygen, ssh, scp, sftp, sftp-server) | 7.4 | 10.6p2, OpenSSL 3.5.10 statique à l'intérieur ; parcours de connexion de Dell porté | ⬆️ |
| OpenSSH `sshd-session`, `sshd-auth` | aucun | ajoutés (OpenSSH 10) | ➕ |
| `ssh-add`, `ssh-agent`, `ssh-keyscan`, `ssh-keysign`, `ssh-pkcs11-helper`, `etc/ssh/moduli` | présents | retirés : rien dans le firmware ne les appelle | ❌ |
| `etc/ssh/sshd_config`, `etc/sysapps_script/sshd.startup` | ceux de Dell | remplacés par les nôtres, pour OpenSSH 10 | 🔧 |
| OpenSSL des programmes de Dell (libssl, libcrypto, openssl) | 1.0.2h | 1.0.2u + correctifs Debian ELTS (Freexian), même SONAME | ⬆️ |
| BusyBox | 1.8.2 | 1.36.1 + 43 correctifs | ⬆️ |
| Binaire BusyBox de Dell | `bin/busybox` | gardé entier sous `bin/busybox.dell` pour 17 applets (init, getty, login, telnetd, mount, umount, fdisk, arp...) | ✅ |
| bash | 3.2.0 | 5.3.20 | ⬆️ |
| zlib | 1.2.3 | 1.4 | ⬆️ |
| libxml2 | 2.9.0 | 2.9.14 + correctifs Debian | ⬆️ |
| libpng | 1.2.20 | 1.2.59 | ⬆️ |
| libcurl | 7.17.0 | 8.23.0, modifiée pour envoyer l'identification Basic vide dont a besoin le client CIM de Dell | ⬆️ |
| net-snmp : cœur, agent, utilitaires | 5.4.1 | 5.4.4 | ⬆️ |
| net-snmp `libnetsnmpmibs`, `libnetsnmptrapd`, `snmpd` | contiennent du code Dell | inchangés | ✅ |
| Appweb 2.4.2 (serveur web) et modules de Dell (`libDataHandler.so`, `libavctAuth.so`...) | ceux de Dell | inchangés | ✅ |
| `libappweb.so.2.4.2` | compilation de Dell | une correction de 4 instructions ARM dans `MprSocket::openServer` : écoute toujours sur `::` (IPv4 et IPv6) | 🔧 |
| `appweb.conf.template` | `SSLCipherSuite ${SSL_CIPHER_SUITES}` | chiffrements DHE (groupe de 1024 bits), nuls, export, faibles et RC4 exclus | 🔧 |
| `mime.types` | | ajout de `image/svg+xml svg` | 🔧 |
| Programmes fermés : `fullfw` (IPMI, UDP 623), `avct_server` (console, 5900), `guiDataServer`, `ipmiextd` | ceux de Dell | inchangés, fonctionnent comme avant | ✅ |
| Linux-PAM 0.81.8 et modules PAM de Dell | ceux de Dell | inchangés | ✅ |
| Heimdal 1.2.1, cyrus-sasl 2.1.23, OpenLDAP 2.4.32 (connexion Active Directory) | ceux de Dell | inchangés | ✅ |
| sfcb 1.2.5, openwsman | ceux de Dell | inchangés | ✅ |
| libsqlite3 3.4.1, libxslt, uriparser, ldns, unzip | ceux de Dell | inchangés | ✅ |
| dhcp6c, nsupdate, portmap, msmtp, sysklogd, tcpdump, ethtool, iptables 1.4.0, e2fsprogs 1.40.7, ifplugd, gdb | ceux de Dell | inchangés | ✅ |
| Pages web de Dell (`/login.html`, page de mise à jour et de Rollback...) | celles de Dell | toujours dans l'image, sous leur propre nom | ✅ |
| `start.html` | mène à `/login.html` | mène à nos pages web | 🔧 |
| `index.html`, `vkvm.html`, `sysSummary.jsesp` | les boutons de console lancent Java ou ActiveX | les boutons de console ouvrent la console HTML5 dans un nouvel onglet | 🔧 |
| `index.html`, `ssologin.html`, `login.html` | la connexion unique (Kerberos) mène aux pages de Dell | elle mène à nos pages, ou à notre page de connexion si elle échoue | 🔧 |
| `functions.js` | | le port du relais de console rejoint les ports vérifiés contre les conflits | 🔧 |
| `sclogin.html` (connexion par carte à puce) | un contrôle ActiveX | une courte page qui dit qu'il n'existe plus | 🔧 |
| `etc/init.d/preinit.sh` | | lance le script de graine aléatoire | 🔧 |
| `etc/init.d/postinit.sh`, `postinit_adv.sh` | | lancent le relais de console | 🔧 |
| Jars Java de `/software/` (16 : `avctKVM.jar`, `avctKVMIO*.jar`, `avctVM*.jar`, `avctJPCSC*.jar`, `jpcsc.jar`, 3,07 Mo) | ceux de Dell | gardés, pour les clients lourds seulement ; nos pages ne s'en servent pas | ✅ |
| `.cab` ActiveX de `/software/` (`AVCT_KVM_VM.cab`, `rac5scl.cab`, `scadplugin.cab`, 4,65 Mo, Internet Explorer seulement) | ceux de Dell | retirés | ❌ |
| Pages qui ne font que charger Java ou ActiveX (`viewer.esp`, `activeXViewer.esp`, `rac5vkvm.js`, `winkvm.asp`, `winvkvm.htm`) | celles de Dell | retirées | ❌ |
| Interface web HTML5 (`/public/<hash>/`), avec les paquets de langues tirés du firmware de Dell | aucune | ajoutée | ➕ |
| Console HTML5 (modules de la page, worker de décodage, `codec.wasm`) | aucune | ajoutée | ➕ |
| Relais de console `idrac6-relay` (WebSocket sur TLS, port 5901) et son script de démarrage | aucun | ajouté | ➕ |
| `I_2000_random_seed.sh` (graine aléatoire conservée d'un démarrage à l'autre) | aucun | ajouté | ➕ |

Ce que les programmes de Dell liés dynamiquement ne pourront jamais avoir : TLS 1.3 et ChaCha20 (OpenSSL 1.0.2 n'a
ni l'un ni l'autre). Le HTTPS du port 443 reste en TLS 1.2 tant que le serveur web de Dell n'est pas remplacé. Le SSH
est OpenSSH 10 avec des algorithmes actuels seulement : les clients sans curve25519 ni ECDH P-256 ne se connectent
plus.

### Flasher

La page de mise à jour du firmware de Dell suffit.

1. Téléchargez `idrac6-ng-VERSION.d6` (par exemple `idrac6-ng-2.95.02.d6`) depuis la [dernière version](https://github.com/Le-Syl21/idrac6-ng/releases/latest) ;
   les pages de mise à jour le prennent sous ce nom, `racadm fwupdate` le veut renommé `firmimg.d6`.
   Exportez les réglages de votre iDRAC et gardez une copie du firmware 2.92 de Dell (`firmimg.d6`, tiré de
   `ESM_Firmware_KPCCC_LN32_2.92_A00.BIN` de Dell) hors du serveur.
2. Ouvrez `https://IDRAC/login.html` et connectez-vous. Remote Access, iDRAC6, Update : choisissez le `.d6`, Upload.
3. Laissez « Preserve Configuration » coché, Next, confirmez. L'écriture prend quelques minutes ; ne l'interrompez
   pas. L'iDRAC redémarre avec le nouveau firmware. Réglages, utilisateurs et clés SSH sont conservés.

À partir d'idrac6-ng 2.95 (Build 02), nos propres pages le font aussi : onglet Mise à jour, Mise à jour du micrologiciel.
Elles montrent aussi le firmware en service et celui en attente, et le retour arrière bascule sur celui en attente.

Sur un vrai R710 : envoi 3 min 20 s, écriture 4 min, SSH répond environ 2 minutes après le redémarrage.
Flashé depuis les 2.90 et 2.92 de Dell sur des R710 des deux révisions système (I et II) et sur un R510 à
processeurs Westmere.

Sans navigateur, ou depuis un vieux firmware : [idrac6-tftp-workaround](https://github.com/VaylenGit/idrac6-tftp-workaround)
(un script Python, licence MIT, de VaylenGit) envoie le `.d6` par le même téléversement web que la page de Dell, lance
l'écriture, attend le redémarrage et vérifie la version qui revient. Son auteur l'a écrit pour les premiers firmwares
d'iDRAC6, comme le 1.98, dont le client TFTP fait échouer `racadm fwupdate` après quelques mégaoctets : c'est un moyen
de passer d'abord au 2.92 de Dell, puis au nôtre.

### Revenir au firmware de Dell

L'iDRAC garde deux firmwares : une mise à jour écrit celui en attente et le rend actif, donc **le 2.92 de Dell reste
dans la partition en attente** après l'installation d'idrac6-ng.

- **Rollback, en un clic** : sur la même page de Dell (`https://IDRAC/login.html`, Update), Rollback, Next, confirmez.
  L'iDRAC bascule sur l'autre partition et redémarre, en quelques secondes. Vérifié sur un vrai R710 : le firmware de
  Dell démarre, avec les mêmes réglages.
- Après deux mises à jour d'idrac6-ng de suite, le firmware en attente est lui aussi idrac6-ng : flashez alors le
  `firmimg.d6` de Dell avec la même page de mise à jour.

Détails, les autres chemins de retour (racadm, récupération par U-Boot) et ce qui a été prouvé :
[docs/fr/rollback.md](docs/fr/rollback.md).

### Compatibilité

Testé sur l'émulateur et, pour le flashage, les pages, SSH, Active Directory et le retour arrière, sur un vrai R710 ;
le flashage, les pages et SSH aussi sur deux autres R710 et un R510. Deux utilisateurs ont flashé un R610 et
signalent que tout fonctionne bien ([le premier](https://github.com/Le-Syl21/idrac6-ng/issues/1),
[le second](https://github.com/Le-Syl21/idrac6-ng/issues/1#issuecomment-8239805893)) ; un autre dit la même chose d'un R410 sur Discord.

- **Navigateurs** : Chromium et Firefox sous Linux fonctionnent pour la connexion (utilisateurs locaux et Active
  Directory), l'authentification unique, la console et les médias virtuels. Les navigateurs sous Windows ne sont pas
  encore testés. Safari n'a pas été testé par nous : un utilisateur [signale](https://github.com/Le-Syl21/idrac6-ng/issues/1#issuecomment-8239805893)
  que tout fonctionne très bien depuis un Mac.
- **Firefox et la console** : Firefox garde les exceptions de certificat par port ; acceptez donc aussi une fois le
  certificat de l'iDRAC sur le port du relais (`https://IDRAC:5901/`) ; la page de console y mène.
- **Authentification unique** : ouvrez l'iDRAC par son nom, jamais par son adresse, et autorisez le navigateur à lui
  envoyer son ticket Kerberos (réglages par navigateur dans [docs/fr/active-directory.md](docs/fr/active-directory.md),
  « Navigateurs »).

La matrice complète, navigateur par navigateur et client par client : [docs/fr/compatibility.md](docs/fr/compatibility.md).

### Clients lourds et jars Java

Les jars Java de Dell restent dans `/software/` uniquement pour les programmes qui les téléchargent depuis l'iDRAC,
comme [DomiStyle/docker-idrac6](https://github.com/DomiStyle/docker-idrac6) (la visionneuse de Dell sous Java 8 dans
un conteneur) ou la visionneuse de Dell lancée à la main (elle demande Java 8). Nos pages ne s'en servent jamais. Le
port 5900 (serveur de console de Dell) est inchangé. Les clients testés avec ce firmware sont listés dans
[docs/fr/compatibility.md](docs/fr/compatibility.md), « Clients lourds ».

### Le construire soi-même

La construction part de votre propre copie du firmware 2.92 de Dell et la modifie ; chaque modification vérifie ce
qu'elle remplace et s'arrête si les octets ne sont pas ceux attendus. Il faut Docker ; les tests tournent dans QEMU.
Étapes : [docs/fr/build.md](docs/fr/build.md). L'émulateur : [docs/fr/qemu.md](docs/fr/qemu.md).

### Documentation

| | |
|---|---|
| [docs/fr/dell-changes.md](docs/fr/dell-changes.md) | chaque modification du firmware de Dell, exactement |
| [docs/fr/packages.md](docs/fr/packages.md) | les composants libres : versions, correctifs et vérifications |
| [docs/fr/rollback.md](docs/fr/rollback.md) | les chemins de retour au firmware de Dell |
| [docs/fr/compatibility.md](docs/fr/compatibility.md) | navigateurs et autres clients, tels que testés |
| [docs/fr/active-directory.md](docs/fr/active-directory.md) | connexion Active Directory et authentification unique |
| [docs/fr/console.md](docs/fr/console.md) | la console HTML5 et son relais |
| [docs/fr/webui.md](docs/fr/webui.md) | les pages web HTML5 |
| [docs/fr/build.md](docs/fr/build.md), [docs/fr/qemu.md](docs/fr/qemu.md) | construction et tests |

### Aide et retours

Questions, signalements, essais sur d'autres modèles : [Discord](https://discord.gg/4CFgD3GWME) ou les
[issues](https://github.com/Le-Syl21/idrac6-ng/issues).

### Licence

MIT pour le code et la documentation de ce dépôt ([LICENSE](LICENSE)). Le firmware de Dell, les paquets intégrés à
l'image et les visionneuses fournies gardent leurs propres licences.

### Avertissement

idrac6-ng n'est ni affilié à Dell, ni approuvé, ni pris en charge par Dell. Dell, iDRAC et PowerEdge sont des marques
de Dell Inc. L'image contient le firmware de Dell avec les modifications listées ci-dessus. **Vous flashez à vos
risques et périls** : gardez sous la main le firmware de Dell et vos réglages, et ne flashez pas un serveur dont vous
ne pouvez pas vous permettre de perdre l'accès.
