<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../packages.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Composants open source : ce que contient la 2.92 de Dell, ce que nous remplaçons

État au 2026-12-03. Les versions des fichiers de Dell ont été lues dans les binaires du système de fichiers racine extrait
(chaînes, tables de symboles) ; « amont » a été lu sur les sites des projets eux-mêmes. `packages/elfdep.py` liste qui
a besoin de quelle bibliothèque et de quels symboles ; `packages/abi.py` compare deux compilations d'une bibliothèque.

Le cadre, dont rien ne peut changer : noyau 2.6.23.1, ARM OABI avec virgule flottante logicielle, glibc 2.3.6
avec LinuxThreads, et les programmes fermés de Dell liés à elle.

## Remplacés

| Composant | Dell | Le nôtre | Comment il s'intègre |
|---|---|---|---|
| OpenSSH (sshd, ssh-keygen, ssh, scp, sftp, sftp-server) | 7.4 | 10.6p2 | dynamique, lié à la libc et à la libpam de Dell (les modules PAM doivent être chargés par dlopen), OpenSSL 3.5.10 statique à l'intérieur, non exporté |
| OpenSSL pour les programmes de Dell (libssl, libcrypto, openssl) | 1.0.2h | 1.0.2u + correctifs Debian ELTS (Freexian) u11, jusqu'à CVE-2025-9230 | même SONAME ; 4091 et 604 symboles, aucun de ceux qu'un programme importe n'est perdu ; aucune des deux n'a de versions de symboles |
| BusyBox | 1.8.2 | 1.36.1 + 43 correctifs | aucune commande n'est perdue : 211 noms, 196 servis par le nôtre, 15 par le binaire de Dell, voir plus bas |
| bash | 3.2.0 | 5.3.20 | utilisé par quatre scripts de démarrage ; celui de Dell exécute du code venu de variables d'environnement (CVE-2014-6271, prouvé avec qemu-arm) |
| zlib | 1.2.3 | 1.4 | même SONAME, seuls des symboles internes sont perdus |
| libxml2 | 2.9.0 | 2.9.14 + Debian bookworm u6 | même SONAME et mêmes versions LIBXML2_* ; les symboles perdus (xmlExp*) ne sont importés par personne |
| libpng | 1.2.20 | 1.2.59 | 207 symboles, 0 perdu |
| libcurl | 7.17.0 | 8.23.0 | interface publique ; HTTP seulement, comme celle de Dell. Correctif : voir plus bas |
| net-snmp core, agent, helpers | 5.4.1 | 5.4.4 | les modules MIB de Dell et snmpd restent ; fichier des changements : CVE-2008-4309 entre autres |

`packages/sources.txt` fixe chaque source par son SHA-256 ; `fetch.sh` vérifie aussi la signature de l'amont quand la
clé est dans `packages/keys`. Somme de contrôle seulement : libpng, les jeux de correctifs Debian, OpenSSL 1.0.2u, net-snmp, OpenLDAP.

Ce que les programmes de Dell liés dynamiquement ne peuvent jamais obtenir : TLS 1.3, ChaCha20 (OpenSSL 1.0.2 n'a ni l'un
ni l'autre), et tout correctif d'OpenSSL que plus personne ne publie pour la 1.0.2. HTTPS reste en TLS 1.2 tant qu'appweb n'est pas remplacé.

BusyBox 1.36.1 est le choix du propriétaire : la dernière version que l'amont qualifie de « stable » (la 1.38.0, qualifiée d'« unstable », a
été compilée et testée avant elle). L'amont n'a pas publié de 1.36.2 : sa branche 1_36_stable s'arrête à 1.36.1.

Règle du propriétaire : chaque service de l'original reste, avec le réglage de Dell. Telnet reste aussi, désactivé par défaut comme dans
le `/etc/pm.conf` de Dell (`pm_bool_telnet_enabled, bool, true, false`), un fichier auquel nous ne touchons pas.

### OpenSSH : le parcours de connexion de Dell, et le vieux noyau

Le sshd de Dell (désassemblé) diffère de la 7.4 en deux endroits, tous deux portés dans
`packages/patches/openssh-10.6p2-idrac6.patch` : chaque nom se connecte comme l'utilisateur Unix `racuser`, avec le répertoire
personnel que libosi donne pour le compte ; et un message quand PAM refuse une session (limite atteinte). Seul
`sshd-session` est lié à libosi et libaim.

| Demandé par OpenSSH 10 | Sur ce noyau |
|---|---|
| filtre seccomp, no_new_privs | absent (3.5) ; le bac à sable est `rlimit`, plus chroot vers /var/empty et uid sshd |
| ppoll, pselect6 | absents sur ARM 2.6.23 ; le pselect propre à OpenSSH avec un self-pipe |
| getrandom | absent ; OpenSSL 3.5 lit /dev/urandom après avoir attendu sur /dev/random |
| closefrom, accept4, F_DUPFD_CLOEXEC, O_CLOEXEC | code de compatibilité ; `cc.sh` cache les deux derniers à tous les programmes |

La séparation des privilèges est maintenant réelle (Dell la désactivait) : un moniteur en root, le processus d'avant authentification en
`sshd`, la session en `racuser`. Algorithmes : clés d'hôte Ed25519, ECDSA P-256 et RSA 3072 (une clé RSA existante
est gardée, DSA supprimée) ; mlkem768x25519, sntrup761x25519, curve25519, ecdh-p256 ; ChaCha20-Poly1305, AES-GCM,
AES-CTR ; umac-128-etm et MAC SHA-2. Disparus : signatures ssh-rsa SHA-1, MAC SHA-1 et RIPEMD, Diffie-Hellman
sur corps fini (et le fichier moduli, 553 Ko copiés en flash à chaque démarrage). Les clients sans curve25519
ni ECDH P-256, et sans l'un de ces chiffrements et MAC, ne se connectent plus.

`ClientAliveCountMax 0` ne met plus fin aux sessions inactives (à partir d'OpenSSH 8.2) : `ChannelTimeout` et
`UnusedConnectionTimeout` le font. Non gardés, rien ne les appelle : ssh-add, ssh-agent, ssh-keyscan, ssh-keysign,
ssh-pkcs11-helper. Pas de Subsystem sftp : le shell est clpd, qui ne l'a jamais lancé.

Entropie : le noyau démarre vide à chaque démarrage. `I_2000_random_seed.sh` stocke 512 octets en flash et les mélange
(sans crédit), appelé par `preinit.sh`, que le constructeur modifie (les scripts de démarrage sont une liste) ; avant la toute première clé, `sshd.startup` attend, 120 s au plus, 128 bits dans le réservoir.

### BusyBox : ce qui reste au binaire de Dell

Le binaire de Dell a 211 applets et l'image 211 liens, un pour chacun. Les 211 liens sont toujours là, au même endroit.
Le nôtre a 200 applets : 198 de ces 211, plus `mim` et `nologin`, qui n'ont pas de lien. 194 liens vont au nôtre, 17 au
binaire de Dell, gardé entier sous `/bin/busybox.dell` :

| Nom | Pourquoi celui de Dell |
|---|---|
| init, linuxrc, halt, reboot, poweroff | Dell y écrit l'enregistrement de démarrage d'U-Boot via /dev/aess_memdrv ; l'amont non |
| getty, login, telnetd, vlock | liés au PAM de Dell et à `racuser` ; getty a les options de Dell (`-H AVOCENT -u root -a`) |
| fdisk, arp (le nôtre les a, non liés) | leur sortie est analysée : `fdisk -lu` par mountMaser.sh et formatHDimg.sh, `arp -n` par un programme de Dell |
| mount, umount | l'umount de Dell libère le périphérique loop par défaut, la 1.36 seulement avec `-d` ; fullfw remonte le scratchpad par un simple umount/mount, et avec les 8 périphériques loop pris (matériel réel) le scratchpad restait démonté et les envois de firmware échouaient |
| runlevel | l'amont l'a toujours ; aucun script ne l'appelle, gardé tel quel |
| catv, length, lzmacat | absents de la 1.36.1 de l'amont |

`packages/applets.sh` vérifie les 211 dans l'invité en marche.

#### Correctifs postérieurs à la 1.36.1

`packages/patches/busybox-1.36.1/`, un fichier par correctif, appliqués dans l'ordre. « up » est un commit de git.busybox.net postérieur à
1.36.1 (modifications de la suite de tests laissées de côté), « Deb » un correctif du 1:1.38.0-3 de Debian (.dsc sur deb.debian.org). Le lien
entre une CVE et un correctif est celui du suivi de sécurité Debian ou du commit lui-même, sauf mention (*) : c'est alors notre lecture de la
description.

| Fichier | Source | CVE |
|---|---|---|
| 0001, 0005, 0006, 0028 (ash) | up 3e83699ce, d417193cf, ed4a24dfd, 5eee8017a | 0005 : CVE-2022-48174 |
| 0034 (ash) | up a448b6d5b, une déclaration anticipée déplacée | CVE-2026-38754 |
| 0040 (ash) | Deb | CVE-2026-38755 |
| 0002, 0004, 0009 (awk) | up 5dcc443db, 113685fbc, 49340d93e | 0002 : CVE-2021-42380 |
| 0003, 0010 (awk) | up 0256e00a9, 38335df9e | CVE-2023-42364, CVE-2023-42365 |
| 0008 (awk) | up fb08d43d4 | CVE-2023-42363 |
| 0016, 0039 (awk) | up 15666f3e9 ; Deb | 0039 : CVE-2023-42366 |
| 0037 (une ligne déplacée), 0038 (awk) | Deb | CVE-2026-38753, CVE-2026-38752 |
| 0011 (tar, cpio...) | up 9a8796436 | CVE-2023-39810 (une option, désactivée par défaut en amont, activée dans le nôtre) |
| 0012, 0017, 0043 (tar) | up f5e1bf966, 436223e2b ; Deb | CVE-2025-46394 |
| 0013, 0014, 0036 (tar) | up 3fb6b31c7, 599f5dd8f, partie compilation de c8eb86140 | CVE-2026-26157, CVE-2026-26158 |
| 0026, 0027 (tar) | up 5da20102b, 382008b3f | CVE-2026-108119 (*) |
| 0025 (bunzip2), 0033 (unzip) | up 14f6b6b58, b3df05ff7 | |
| 0020-0022, 0032, 0035 (dpkg) | up e2c5cc042, 43a9d7d31, f5a4a02a1, aac079e98, d5cc94063 (un commentaire laissé de côté) | CVE-2026-88835 (*), CVE-2026-88842 (*) |
| 0029, 0031 (rpm) | up 5450a8ed7, 9e5f17708 | |
| 0007, 0018, 0030 (udhcpc) | up e265c8d4c, fd1972099, 56e9d36bb | CVE-2026-88833 (*) |
| 0019, 0024 (httpd) | up 339e3c62f, b829bba95 | CVE-2026-88831 (*) |
| 0023 (passwd, group) | up c2dec52d3 | CVE-2026-88839 (*) |
| 0015 (svlogd) | up cd8427b8e | |
| 0041 (wget), 0042 (netstat) | Deb | CVE-2025-60876, CVE-2024-58251 |

Non repris : udhcpc6, ftpd, tftpd, la grande version de nslookup, volume_id et TLS ne sont pas dans notre compilation ; mount pour d'autres
utilisateurs que root (CVE-2026-88838), notre binaire n'est pas setuid ; yescrypt dans httpd (CVE-2026-88837), la glibc 2.3.6 n'en a pas.
Ouvertes, le suivi ne nomme aucun correctif : CVE-2026-124747 (wget, reprise FTP), 124745 (tar ; 0027 touche cette zone), 124744 (cpio),
124737 (client tftp avec une petite taille de bloc), 92205 et 90954 (archives, dpkg-deb), 124739, 124738, 88834, 88829
(httpd). Le firmware de Dell ne démarre aucun httpd BusyBox, et ce qu'il ne démarre pas peut toujours être lancé à la main.
Le binaire 1.8.2 de Dell reste dans l'image : les 15 noms ci-dessus n'ont aucun de ces correctifs.

Portés dans le nôtre : les deux contournements de l'ash de Dell (execve retenté sur EFAULT ; une commande tuée par SIGSEGV relancée
une fois), la disposition en colonnes de `ps` (fullfw lance `ps | cut -c 23-`), `udhcpc -H`. Ajoutés : `mdev -s` pour un
noyau sans /sys/dev, un chmod après mkdir (le JFFS2 de ce noyau stocke le mode sans l'umask : 0755 en
mémoire, 0777 après le montage suivant ; la 1.8.2 faisait un chmod par hasard), ppoll/utimensat/futimens, `dmesg` affichant les niveaux (un script de démarrage les coupe).
`packages/bbcmp.py` compare applets et options, `packages/bbout.sh` la sortie, dans la machine en marche.

### libcurl

Le client CIM de Dell se connecte à sfcbd avec un utilisateur et un mot de passe vides ; curl 7.17 envoyait « Authorization: Basic Og== »,
curl 8 n'envoie rien et chaque racadm par SSH échoue avec « Invalid username/password ». Le correctif rétablit l'envoi.

### appweb et IPv6

`MprSocket` n'initialise jamais le membre qui choisit IPv6, si bien qu'avec l'OpenSSL de Dell appweb écoutait par hasard sur
`::`, et avec un autre sur 0.0.0.0. Le constructeur change quatre instructions de `MprSocket::openServer` dans la
`libappweb.so` de Dell (il s'arrête si ce ne sont pas celles qu'il connaît) pour fixer ce membre : la seule modification d'un binaire de Dell,
décrite dans docs/fr/dell-changes.md. Une première version écrivait `Listen [::]:port` à la place : les requêtes HTTPS n'étaient alors
plus attribuées à l'hôte virtuel SSL, le cookie de session perdait `secure` et les redirections disaient `http://`. Une copie
des connexions IPv6 vers un appweb en IPv4 a aussi été essayée : appweb voyait ces clients comme 127.0.0.1.

### bash 5.3 et les scripts shell

Quatre scripts démarrent `/bin/bash` (`S_7600_appweb.sh`, `S_7601_dataserver.sh`, `syslog.sh`, `ifplugd`), guiDataServer le fait
pour la console de diagnostic, dhcp6c pour `network-functions`. Le bash de Dell et le nôtre, dans le même invité : `bash -n` des deux
premiers donne le même résultat ; les traces `-x` des deux pour `restart`, `syslog.sh restart` et `reconfig`, `ifplugd status`, un mauvais argument
et `change_resolv_conf` exécutent les mêmes commandes, à l'ordre près des membres de pipeline et à la façon dont les mots sont
cités dans la trace ($'\t'), et le « Killed » d'un enfant est signalé avec sa ligne. La page de diagnostic (`arp`) répond.
Shellshock : CVE-2014-6271, 6277, 6278, 7169, 7186, 7187 vérifiées ; la 5.3.20 les refuse toutes, celui de Dell est vulnérable à 6271 et 7169 et
plante sur 7186 et 6277.

`/bin/sh` est l'ash de BusyBox : `ash -n` de 70 fichiers commençant par `#!/bin/sh` (ou la coquille `#/bin/sh`) donne le même
verdict et le même code de sortie avec la 1.8.2 de Dell et avec la 1.36.1 (trois ont des erreurs de syntaxe dans les deux : `brorch_backup.sh`,
`S_7010_snmpd.sh`, `network-functions`, ce dernier étant destiné à bash). Ce qu'ils affichent au démarrage a été comparé par
`test.sh diff`, les commandes dont ils analysent la sortie par `bbout.sh` ; aucun autre script n'a été exécuté ligne par ligne.

## Laissés, et pourquoi

| Composant | Pourquoi |
|---|---|
| glibc 2.3.6 | les programmes de Dell et le chargeur de modules du noyau dépendent de ses LinuxThreads ; une plus récente demande un noyau plus récent. Les bogues de son résolveur et de gethostbyname restent atteignables par les noms que la machine résout |
| appweb 2.4 (80, 443) | les modules de Dell sont compilés contre ses entrailles (C++) ; l'issue est de remplacer l'application web |
| ipmiextd, fullfw (udp 623), avct_server (5900) | fermés |
| Linux-PAM 0.81.8 | les modules de Dell utilisent pam_modutil et des parties internes ; la 1.x en retire certaines |
| Heimdal 1.2.1, cyrus-sasl 2.1.23, OpenLDAP 2.4.32 | connexion Active Directory ; 21, 8 utilisateurs. SONAME changés (Heimdal 7, sasl .so.3). OpenLDAP 2.4.59 irait pour le SONAME mais demande les en-têtes SASL de la 2.1.23 ; sortant vers un serveur configuré seulement. Connexion contre un DC Samba vérifiée tels quels (`docs/fr/active-directory.md`) |
| libsqlite3 3.4.1, libxslt, uriparser, ldns, unzip | données locales seulement |
| sfcb 1.2.5 (127.0.0.1:5988), openwsman | fournisseurs et greffons de Dell compilés contre eux |
| libnetsnmpmibs, libnetsnmptrapd, snmpd | code de Dell à l'intérieur |
| dhcp6c, nsupdate (BIND 9 statique), portmap, msmtp, sysklogd, tcpdump, ethtool, iptables 1.4.0, e2fsprogs 1.40.7, ifplugd, gdb | outils statiques ou locaux. Par exposition, les suivants sont dhcp6c (IPv6 désactivé par défaut) et msmtp (déjà lié au nouvel OpenSSL) |

## Java et ActiveX

Retirés : les 3 `.cab` ActiveX de `usr/local/www/software` (4,65 Mo), `viewer.esp`, `activeXViewer.esp`,
`rac5vkvm.js`, `winkvm.asp`, `winvkvm.htm`. Les 16 jars Java de `software/` (3,07 Mo) sont gardés, seulement pour les clients lourds
comme DomiStyle/docker-idrac6 qui les téléchargent depuis l'iDRAC ; nos pages ne s'en servent pas. `sclogin.html` (connexion par carte à puce) était une page autour d'un contrôle ActiveX : elle le dit maintenant.

Les nomment encore : `vkvm.html` et `sysSummary.jsesp` (boutons de console, maintenant 404 pour ActiveX ; le fichier de lancement Java
arrive toujours, et ses jars sont de nouveau là), `blank.html` (un `/plugins/vm/rac5vm.cab` que Dell ne livrait plus),
`appweb.conf` (`Location /viewer.jnlp`, gardé : la nouvelle console utilise ses identifiants à usage unique), guiDataServer
(écrit le jnlp), libavctAuth, libDataHandler.
