<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../dell-changes.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Ce qui change dans le firmware de Dell

**Aucun programme de Dell n'a été modifié, sauf une correction de quatre instructions dans la compilation par Dell
d'Appweb 2.4.2 (Mbedthis, open source).** L'application web a été remplacée par la nôtre, et les logiciels open source
du firmware ont été mis à jour. Le noyau et U-Boot sont ceux de Dell, octet pour octet, et l'en-tête de l'image aussi,
sauf la version (`firmware/verify.py`).

## La version : 2.95 (Build 01)

Le firmware se présente comme 2.95 (Build 01) ; son nom reste celui de Dell. Les octets de version de l'en-tête de
l'image (8-10 : majeure, mineure, build) valent 2, 95, 1 au lieu de 2, 92, 5, et la première ligne de `/etc/fw_ver`
est `2.95.01` au lieu de `2.92.05` (ses autres lignes, la date de compilation, sont celles de Dell). racadm affiche
alors « Firmware Version = 2.95 », « Firmware Build = 01 », et l'API de données web `fwVersion`
« 2.95 (Build 01) ». `build.py --only-removal` garde la version de Dell.

Pourquoi 2.95 et pas un nouveau numéro majeur : le programme de mise à jour de Dell (`/avct/sbin/os`,
`threadFirmwareUpdate`) ne lit que le numéro mineur de l'en-tête et le compare à ce qu'exige la carte. Il refuse un
mineur de 79 ou moins quand `/tmp/blk_dwngrde` existe, abandonne sans rien dire sur une carte de révision système II
quand le mineur vaut 40 ou moins (la page de mise à jour reste alors à 10 %), et refuse un mineur inférieur à
`/tmp/minfwver`, que `fullfw` met à 65 quand il trouve des processeurs Westmere. Un mineur au-dessus du 92 de Dell
passe sur toutes les cartes.

Tout ce qui suit est fait par `firmware/build.py` à partir du propre `firmimg.d6` de l'utilisateur. Chaque
modification vérifie ce qu'elle remplace et arrête la compilation si le texte ou les octets ne sont pas ceux attendus.

## L'unique correction binaire : le socket d'écoute d'Appweb

Fichier : `usr/local/lib/appweb/libappweb.so.2.4.2` (aussi atteint sous `libappweb.so` et `libappweb.so.2`, trois
copies dans le cramfs). Fonction `MprSocket::openServer`, décalage dans le fichier **0x5e354**, 16 octets.

Le bogue : openServer choisit entre un socket IPv6 sur `::` et un socket IPv4 sur `0.0.0.0` d'après un membre de
l'objet au décalage +80 (`ipv6`), qu'aucun constructeur n'initialise. Le choix dépend de ce que le tas contenait
auparavant : avec l'OpenSSL 1.0.2h de Dell, appweb écoutait sur `::` (IPv4 et IPv6), avec OpenSSL 1.0.2u sur
`0.0.0.0` seulement (pas d'IPv6).

| | Octets | ARM (petit-boutiste) |
|---|---|---|
| avant | `1c301be5` | `ldr r3, [fp, #-28]` (le MprSocket) |
| | `503093e5` | `ldr r3, [r3, #80]` (membre `ipv6`) |
| | `000053e3` | `cmp r3, #0` |
| | `4200000a` | `beq` +0x110 (chemin IPv4) |
| après | `1c201be5` | `ldr r2, [fp, #-28]` |
| | `0130a0e3` | `mov r3, #1` |
| | `503082e5` | `str r3, [r2, #80]` (ipv6 = 1) |
| | `0000a0e1` | `nop` (`mov r0, r0`) |

Le chemin IPv6 est alors toujours pris : un seul socket sur `::`, qui accepte aussi les clients IPv4 (IPv4-mapped),
comme l'image de Dell le faisait par hasard. Les 16 octets doivent se trouver exactement une fois dans le fichier,
sinon la compilation s'arrête.

Pourquoi pas autrement :

- `Listen [::]:443` dans `appweb.conf` initialise le membre, mais appweb n'attribue alors plus les requêtes HTTPS
  à l'hôte virtuel SSL : le cookie de session perd `secure` et les redirections indiquent `http://`.
- Un programme frontal en IPv6 recopiant vers appweb en IPv4 (essayé) : appweb voit chaque client IPv6 comme
  127.0.0.1, si bien que ses journaux et le blocage des échecs de connexion par adresse deviennent faux.
- Recompiler Appweb 2.4.2 depuis ses sources : les modules de Dell (`libDataHandler.so`, `libavctAuth.so`...) sont
  du C++ compilé contre la version de Dell ; il faudrait prouver la même disposition mémoire et le même comportement
  pour tous.

Vérifié dans QEMU par `packages/test.sh` : écoutes `:::443` et `:::80`, le cookie de connexion a `secure`, `http://`
est redirigé vers `https://`.

## Les fichiers texte de Dell qui sont modifiés

| Fichier | Modification exacte |
|---|---|
| `usr/local/www/start.html` | `location.href = "/login.html"` devient `location.href = "/public/<hash>/index.htm"` (nos pages) |
| `usr/local/www/index.html` | après `var TOKEN_VALUE1 = "<%=ranKeyValue1%>";` ajoute `function html5Console(media)`, qui ouvre `/public/<hash>/index.htm#/console?ST1=<TOKEN_VALUE1>&ST2=<TOKEN_VALUE>` (et `&media=1`) dans un nouvel onglet |
| `usr/local/www/index.html` (authentification unique) | après la même ligne ajoute aussi une ligne : quand le cadre de Dell est ouvert en haut avec une session, et pas depuis le `/login.html` de Dell (le chemin vers les pages de Dell), il va à `/public/<hash>/index.htm#/sso?ST1=..&ST2=..` : une connexion Kerberos (Negotiate) arrive ainsi sur nos pages avec sa session |
| `usr/local/www/ssologin.html` | le corps du 401 Negotiate de l'iDRAC (affiché quand le navigateur n'envoie pas de ticket) : ajoute une ligne qui va à notre page de connexion, `#/sso-failed` |
| `usr/local/www/login.html` | ajoute une ligne : avec `ErrorMsg=Single Sign-On...` dans son adresse (un ticket refusé par l'iDRAC), elle va à notre page de connexion, `#/sso-failed` |
| `usr/local/www/vkvm.html` | `window.open( "viewer.jnlp(` (1) et `window.open( "/data?type=jnlp&get=vmStart(` (1) deviennent `top.html5Console(false, "viewer.jnlp(` et `top.html5Console(true, "/data?type=jnlp&get=vmStart(` ; `top.activeXWindow = window.open(actURL,` (2) devient `top.activeXWindow = top.html5Console(/vmOnly=true/.test(actURL), actURL,` |
| `usr/local/www/sysSummary.jsesp` | les trois mêmes remplacements (2, 4 et 4 occurrences) |
| `usr/local/www/functions.js` | le port du relais de console rejoint les ports que `ChkUniquePort` compare (services.html, vkvmconfig.html, remoteSyslog.html, ldapmgmt.html) : après `gl_portIdx.GLServerPort     = 6;` ajoute `gl_portIdx.relayPort        = 7;` ; dans `LoadUniquePort`, après la ligne de `remoteSyslogPort`, ajoute `LoadRelayPort();` ; avant `function ChkUniquePort()` ajoute `function LoadRelayPort()`, qui lit `/public/relay.json` (une requête synchrone) et place son `"port"` à l'indice 7, ou rien s'il ne peut pas être lu. CRLF conservés |
| `usr/local/www/sclogin.html` | remplacé par une courte page : la connexion par carte à puce nécessitait le contrôle ActiveX, qui a disparu |
| `usr/local/lib/appweb/mime.types` | ajoute la ligne `image/svg+xml svg` avant `image/tiff tiff tif` |
| `usr/local/etc/appweb/appweb.conf.template` | `SSLCipherSuite ${SSL_CIPHER_SUITES}` devient `SSLCipherSuite !kEDH:!aNULL:!eNULL:!EXP:!LOW:!RC4:!SSLv2:${SSL_CIPHER_SUITES}` : appweb proposait d'abord DHE avec un groupe de 1024 bits, que les clients OpenSSL 3 refusent (« dh key too small ») ; plus non plus de chiffrements nuls, export, faibles ou RC4, quel que soit le réglage |
| `etc/init.d/preinit.sh` | après `source /etc/sysapps_script/I_1210_sysklog_syslogd.sh` ajoute `sh /etc/sysapps_script/I_2000_random_seed.sh` |
| `etc/init.d/postinit.sh`, `etc/init.d/postinit_adv.sh` | après `/etc/sysapps_script/S_7600_appweb.sh start` ajoute `/etc/sysapps_script/S_7650_idrac6_relay.sh start` |
| `etc/ssh/sshd_config`, `etc/sysapps_script/sshd.startup` | remplacés par les nôtres (`firmware/overlay/`), pour OpenSSH 10 |

`viewer.jnlp` (servi par le gestionnaire de données de Dell) n'est pas modifié : la page de console y prend ses jetons.
Le `/login.html` de Dell et les pages derrière lui fonctionnent toujours.

## Les fichiers de Dell qui sont retirés

- Clients ActiveX : les 3 `.cab` de `usr/local/www/software/` (`AVCT_KVM_VM.cab`, `rac5scl.cab`, `scadplugin.cab`,
  4,65 Mo, Internet Explorer seulement), et les pages qui ne font que charger Java ou ActiveX : `viewer.esp`,
  `activeXViewer.esp`, `rac5vkvm.js`, `winkvm.asp`, `winvkvm.htm`.
- **Conservés volontairement :** les 16 jars Java de `usr/local/www/software/` (`avctKVM.jar`, `avctKVMIO*.jar`,
  `avctVM*.jar`, `avctJPCSC*.jar`, `jpcsc.jar`, 3,07 Mo). Nos pages ne les utilisent pas ; ils restent seulement pour
  les clients lourds qui les téléchargent depuis l'iDRAC, comme DomiStyle/docker-idrac6 (la visionneuse de Dell sous
  Java 8 dans un conteneur), ou la visionneuse de Dell lancée à la main. Les `.cab` ne tiendraient pas aussi : 7,7 Mo
  étaient libres dans la partition racine, il en reste 4,77 Mo avec les jars.
- Programmes OpenSSH que rien dans le firmware n'appelle : `bin/ssh-add`, `bin/ssh-agent`, `bin/ssh-keyscan`,
  `libexec/ssh-keysign`, `libexec/ssh-pkcs11-helper`, `etc/ssh/moduli`.

## Composants open source remplacés

| Composant | Dell | Le nôtre |
|---|---|---|
| OpenSSH (sshd, ssh-keygen, ssh, scp, sftp, sftp-server ; nouveaux sshd-session, sshd-auth) | 7.4 | 10.6p2, OpenSSL 3.5.10 statique à l'intérieur |
| OpenSSL pour les programmes de Dell (libssl, libcrypto, openssl) | 1.0.2h | 1.0.2u + correctifs Debian ELTS |
| BusyBox | 1.8.2 | 1.36.1 + correctifs ; 17 applets restent sur le binaire de Dell, conservé sous `bin/busybox.dell` (liens `linuxrc`, `init`, `halt`, `reboot`, `poweroff`, `getty`, `login`, `telnetd`, `vlock`, `fdisk`, `arp`, `mount`, `umount`, `runlevel`, `catv`, `length`, `lzmacat`) ; `mount`/`umount` parce que l'umount de Dell libère le périphérique loop par défaut (1.36 seulement avec `-d`) : fullfw remonte le scratchpad par un simple umount/mount, et avec les 8 périphériques loop pris, le téléversement du firmware échouait |
| bash | 3.2.0 | 5.3.20 |
| zlib | 1.2.3 | 1.4 |
| libxml2 | 2.9.0 | 2.9.14 + correctifs Debian |
| libpng | 1.2.20 | 1.2.59 |
| libcurl | 7.17.0 | 8.23.0 |
| net-snmp core, agent, helpers | 5.4.1 | 5.4.4 |

Mêmes noms de fichiers et mêmes SONAME ; détails et vérifications dans docs/fr/packages.md.

## Les fichiers ajoutés

- `usr/local/www/public/<hash>/` : les pages web (`webui/site`, `index.htm` avec sa politique de sécurité), les
  packs de langue fabriqués à partir du firmware de l'utilisateur (`langpack/`), et la console (`console/` : modules
  de page, worker de décodage, `codec.wasm`).
- `usr/local/bin/idrac6-relay` et `etc/sysapps_script/S_7650_idrac6_relay.sh` : le relais de console
  (docs/fr/console.md), WebSocket sur TLS sur le port 5901 ou le port réglé dans notre page de configuration.
- `usr/local/www/public/relay.json` : un lien vers `/tmp/idrac6-relay.json`, où le relais écrit le port qu'il utilise.
- À l'exécution, sur la flash : `/flash/data0/idrac6/relay-port`, le port du relais lorsqu'il a été réglé (absent
  de l'image).
- `etc/sysapps_script/I_2000_random_seed.sh` : conserve une graine aléatoire d'un démarrage à l'autre.
- `bin/busybox.dell` (le BusyBox de Dell, renommé), `libexec/sshd-session`, `libexec/sshd-auth` (OpenSSH 10).

`avct_server` (port 5900), `guiDataServer`, `appweb` et leurs modules, tous de Dell, ne sont pas modifiés et
fonctionnent comme avant.
