<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../build.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Compiler une image de firmware

Il faut Docker, l'image de chaîne de compilation `idrac6-tc` et `work/tc` (toolchain/), le propre firmware Dell de
l'utilisateur dépaqueté par `tools/extract.py` dans `work/292` (`img/firmimg.d6`, `rootfs/`), et pour les tests le
QEMU de docs/fr/qemu.md.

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

La même image est aussi écrite sous le nom `idrac6-ng-X.YY.ZZ.d6` (d'après `VERSION` dans build.py, par exemple
`idrac6-ng-2.95.02.d6`) : c'est le fichier que publie une version, pour que deux builds ne portent jamais le même
nom. `racadm fwupdate` par TFTP veut toujours le nom `firmimg.d6`.

Rien n'est flashé ni envoyé nulle part : `firmimg.d6` est un fichier. Les fichiers de Dell sont lus depuis la copie
de l'utilisateur et ne sont pas dans ce dépôt.

`build.py --only-removal` retire seulement les contrôles ActiveX et les pages Java et ActiveX (les jars Java restent,
pour les clients lourds) ; `--no-NAME` laisse un composant tel que chez Dell (ssh busybox bash openssl zlib xml png
curl snmp web relay), pour trouver un coupable ; `--overlay DIR` ajoute des fichiers. Le composant web place
`webui/site` et la console (`console/web`, sans sa page autonome) sous `/public/<hash>/` ; le composant relay ajoute
`/usr/local/bin/idrac6-relay` et son script de démarrage. Chaque modification d'un fichier texte de Dell est listée
dans docs/fr/dell-changes.md, avec l'unique correction de quatre instructions dans la compilation d'Appweb par Dell.
Il s'arrête si le résultat dépasse la partition de 56 Mo.

`cramfs.py` lit lui-même l'image de Dell (une arborescence dépaquetée a perdu propriétaires et modes), en écrit une
nouvelle, et la relit pour comparer. `mkfirmimg.py`, à partir des trois images de Dell, redonne le `firmimg.d6` de
Dell, octet pour octet. Les mêmes entrées donnent les mêmes octets ; les compilations sous packages/ ont une date fixe
mais n'ont pas été comparées sur deux machines.

## Tailles

Disposition de l'eMMC (U-Boot 1.70) : noyau 8 Mo, système de fichiers racine 56 Mo (58720256 octets), deux fois ;
scratchpad 64 Mo ; le reste.

| Image | octets du rootfs | libre dans la partition | firmimg |
|---|---|---|---|
| Dell 2.92 | 52207616 | 6512640 | 56831032 |
| `--only-removal` (quand les jars étaient retirés aussi) | 44597248 | 14123008 | |
| tout sauf l'interface web (`--no-web`) | 48943104 | 9777152 | 53566520 |
| tout, 2026-12-05 (avec AD, SSO et les jars Java conservés) | 53952512 | 4767744 | 58575928 |

`/flash/data0` (768 Ko) : le répertoire SSH n'est plus rempli à chaque démarrage par un fichier moduli de 553 Ko.

| Machine émulée (hôte chargé, approximatif) | Dell | la nôtre |
|---|---|---|
| démarrage usine, réponse SSH / HTTPS | 155-169 s / 139-197 s | 93-137 s / 108-161 s |
| deuxième démarrage | 60 / 81 s | 55-74 / 64-87 s |
| troisième démarrage | 54 / 77 s | 51-67 / 65-84 s |
| free / buffers / cached, sur 109180 kB | 2456 / 22640 / 59652 kB | 3360 / 21456 / 60068 kB |
| processus | 169-171 | 170-171 |

## L'interface web dans l'image

`build.py` place `webui/site` dans `/public/<8 chiffres hexadécimaux d'un hachage de ses fichiers>/index.htm`, l'un
des rares endroits qu'appweb sert sans session, comme la page de connexion de Dell ; le hachage fait abandonner aux
navigateurs une ancienne copie (appweb n'envoie pas d'en-têtes de cache). `langpack/*.gz`, fabriqué à partir du propre
firmware de l'utilisateur (docs/fr/languages.md), va à côté. Le `start.html` de Dell (`/` y redirige) y mène au lieu
de `/login.html` ; la branche carte à puce va vers notre avis `sclogin.html` ; après une authentification unique
(faite par le serveur web de l'iDRAC), le cadre de Dell lui transmet la session (docs/fr/active-directory.md,
Authentification unique). Chaque page de Dell garde son nom : `https://IDRAC/login.html` est l'interface de Dell, avec sa page de mise
à jour du firmware. La console HTML5 de ce projet a besoin d'une écoute qui n'est pas dans l'image : ses liens mènent à
une page qui le dit et à l'interface de Dell. La CSP est dans une balise meta, SVG est ajouté aux types MIME d'appweb,
rien de nouveau n'écoute.

Vérifié dans QEMU avec Chromium 131 (validation normale, hormis le certificat) : mauvais mot de passe, connexion, 69
pages sur 69 sans message d'erreur, six langues avec leur aide, recherche jusqu'à un réglage, deux réglages modifiés
puis remis, déconnexion, `/data` répond ensuite 401 ; le `login.html` de Dell, connexion, cadres, et la page
`fwupdate.html` avec son champ de fichier et son bouton Rollback. Une erreur de console dans la nôtre, sans effet :
`js/own/fr.js` n'existe pas (404), le français étant intégré. Sur un hôte chargé, un fichier statique prend 0,4-0,8 s
(index 0,6 s, aide d'une langue 0,8 s), le `login.html` de Dell 0,7 s.

## Ce que QEMU ne prouve pas

La flash et l'eMMC réelles, l'acceptation de l'image par U-Boot et son repli sur la précédente, les capteurs I2C, IPMI
(rien ne répond derrière fullfw), la vidéo et l'USB, NCSI et l'agrégation de liens (bonding), les connexions telnet et
série par le BusyBox conservé de Dell, Active Directory/LDAP, WS-MAN, l'e-mail, vFlash et les partages de fichiers
distants, les délais et l'entropie du vrai SoC. `racadm getsysinfo` peut bloquer 90 s peu après un démarrage, sur le
firmware de Dell comme sur le nôtre (pas d'IPMI) : test.sh essaie trois fois et indique quelle tentative a répondu.
snmpd démarre avec les nouvelles bibliothèques, mais n'a répondu à aucune requête sur le banc, ni sur le firmware de
Dell : les réponses SNMP ne sont pas prouvées.
