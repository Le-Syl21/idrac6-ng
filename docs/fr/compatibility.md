<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../compatibility.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Compatibilité

Ce qui fonctionne dans quel navigateur et avec quel autre client, testé sur l'émulateur (`docs/fr/qemu.md`), jamais
sur une machine en service. Dernier passage : 2026-12-05, firmware 2.95 (cette arborescence).

Cases : **fonctionne** ; **fonctionne, avec une étape** (l'étape est donnée) ; **échoue** (avec l'erreur exacte) ;
**non testé** (avec la raison). « Hors de portée dans QEMU » signifie que l'émulateur n'a pas de quoi le faire : pas
de serveur derrière le BMC (pas de vidéo, rien côté USB pour lire un lecteur virtuel ou recevoir une touche), pas de
carte vFlash acceptée par le firmware de Dell.

## Navigateurs

| Fonction | Chromium (Linux) | Firefox (Linux) | Chrome / Edge (Windows) | Firefox (Windows) |
|---|---|---|---|---|
| Connexion, utilisateur local | fonctionne | fonctionne | non testé | non testé |
| Connexion, utilisateur Active Directory | fonctionne | fonctionne | non testé | non testé |
| Authentification unique (Kerberos, Negotiate) | fonctionne, avec une étape : `AuthServerAllowlist` | fonctionne, avec une étape : `network.negotiate-auth.trusted-uris` | non testé (réglage connu, voir plus bas) | non testé (réglage connu) |
| Console : session par le relais | fonctionne | fonctionne, avec une étape : accepter une fois le certificat sur le port du relais (voir Étapes ; le navigateur de test ignore les erreurs de certificat, l'étape elle-même n'a donc pas été exercée) | non testé | non testé |
| Console : décodage vidéo, clavier, souris, tactile, capture d'écran, film, reconnexion (session enregistrée) | fonctionne (321 vérifications) | fonctionne (337 vérifications) | non testé | non testé |
| Console : vidéo, clavier et souris sur un serveur | fonctionne sur un vrai R710 (05/12/2026) : POST, setup du BIOS, consoles texte DOS, GRUB et Linux, saisie par la page | hors de portée dans QEMU ; non essayé sur le R710 | hors de portée dans QEMU | non testé | non testé |
| Médias virtuels : ISO en CD/DVD | fonctionne (attacher, détacher) ; sur un vrai R710, le serveur a démarré Tiny Core Linux 16.2 dessus (05/12/2026) | fonctionne (attacher, détacher) | non testé | non testé |
| Médias virtuels : image disque en disquette | fonctionne (attacher, détacher) ; sur un vrai R710, le serveur a démarré Caldera DR-DOS 7.03 dessus (mode de démarrage BIOS) | fonctionne (attacher, détacher) | non testé | non testé |
| Médias virtuels : image disque en stockage USB | fonctionne (attacher, détacher) ; sur un vrai R710, le serveur a démarré Ventoy 1.1.19 dessus | fonctionne (attacher, détacher) | non testé | non testé |
| Médias virtuels : surcouche en lecture-écriture, « Save changed copy » | hors de portée dans QEMU (aucun hôte n'écrit sur le lecteur) | hors de portée dans QEMU | non testé | non testé |
| Envoi : certificat de l'autorité de l'annuaire | fonctionne | fonctionne | non testé | non testé |
| Envoi : keytab Kerberos | fonctionne | fonctionne | non testé | non testé |
| Page de mise à jour du firmware | non testé (cela flasherait l'émulateur ; c'est la page de Dell qui fait l'envoi) | non testé | non testé | non testé |
| vFlash, envoi et téléchargement | hors de portée dans QEMU (la carte SD émulée est refusée par le firmware de Dell) | hors de portée dans QEMU | non testé | non testé |

Windows n'a pas été testé : aucune machine Windows n'était disponible pour ce passage. Rien ci-dessus n'est une
supposition pour Windows ; les réglages d'authentification unique ci-dessous sont ceux qui sont documentés.

Safari n'a pas été testé non plus. Un utilisateur [signale](https://github.com/Le-Syl21/idrac6-ng/issues/1#issuecomment-8239805893) que le firmware
fonctionne très bien depuis un Mac avec Safari, sur un R610, sans dire lesquelles des fonctions ci-dessus il a utilisées.

### Étapes

- **Firefox, certificat de la console.** Firefox garde les exceptions de certificat par port : accepter le certificat
  de l'iDRAC pour les pages (443) ne couvre pas le port du relais (5901 par défaut). Quand la socket échoue deux fois,
  la page de console le dit et donne un lien vers `https://IDRAC:5901/` : y accepter le certificat, revenir, la console
  se connecte d'elle-même. Chrome et Edge prennent l'exception pour l'hôte, donc pas d'étape. Avec un certificat signé
  par une autorité à laquelle le navigateur fait confiance, aucune étape nulle part.
- **Authentification unique** : le navigateur doit être autorisé à envoyer son ticket Kerberos à l'iDRAC, par son nom
  (une adresse ne fonctionne jamais). Réglages par navigateur et par système : docs/fr/active-directory.md,
  « Navigateurs ».

### Comment cela a été lancé

- `webui/test/compat.sh NODE_MODULES idrac6-pkg` (Chromium et Firefox, Playwright 1.49) : connexion (utilisateur local
  et d'annuaire), session de console, attachement en média virtuel d'une ISO, d'une image de disquette et de la même
  image en stockage USB, les deux envois de la page Active Directory. Environnement : `AD_USER`/`AD_PW`, `UP` (un
  répertoire avec `adca.pem` et `kt.keytab`). Les médias virtuels ne doivent pas être sur « Detach » dans les réglages
  (l'état de l'émulateur les avait détachés ; la page le dit : "No free virtual drive of this kind: virtual media is
  detached in the settings").
- `webui/test/sso.sh` : authentification unique (docs/fr/active-directory.md), 13/13.
- `console/test/run.sh NODE_MODULES OUT chromium|firefox` : la page de console sur une session enregistrée
  (docs/fr/console.md).

## Clients lourds

Programmes autres qu'un navigateur, face au même émulateur (`5900` redirigé vers l'avct_server de l'invité avec
`packages/fwd.py 5900:8900`). L'émulateur n'a pas de serveur derrière lui, donc « KVM » signifie : se connecte, ouvre
le canal vidéo, affiche « No signal » ; « médias virtuels » signifie : l'iDRAC accepte le mappage (aucun hôte ne le
lit).

| Client | Système | KVM | Médias virtuels, image | Médias virtuels, périphérique physique | Licence | Testé avec notre firmware |
|---|---|---|---|---|---|---|
| Visionneuse Java de Dell (`avctKVM.jar` + bibliothèques natives `avctKVMIO`/`avctVM`, tirées du rootfs 2.92) | Linux, Windows, macOS (natives pour chacun) | fonctionne avec Java 8 (Temurin 8) : se connecte (`User login response: 0`), canal vidéo ouvert, « No Signal ». Java 21 : se connecte, puis `NoSuchMethodError: java.awt.Window.getPeer()` (retiré en Java 9) ; TLS demande aussi de vider la liste `jdk.tls.disabledAlgorithms` | dans le programme (menu Virtual Media) ; non essayé (interface graphique seulement) | lecteurs CD et lecteurs de disquette, d'après la description de Dell ; non essayé | celle de Dell ; notre firmware sert toujours les 16 jars à `/software/` (gardés pour les clients lourds ; les `.cab` ActiveX sont retirés) | oui, KVM seulement, à partir des fichiers du rootfs (copie d'étude, non commitée) |
| vmcli de Dell (outils DRAC d'OpenManage, `vmcli -r HOST -u USER -p PW -c IMAGE_OR_DEVICE`) | Linux, Windows | aucun | oui, d'après la description de Dell | oui (CD/DVD, disquette, périphérique USB), d'après la description de Dell | celle de Dell | non testé par nous : ne fait pas partie des fichiers que nous avons |
| skylord123/idrac6-rs 0.1.1 (`idrac6`) | Linux, Windows, macOS | échoue tel que publié : `downloading viewer.jnlp returned HTTP 401` (il demande `viewer.jnlp(HOST@0@idrac@ms)` sans `@ST1=`, que le firmware 2.92 exige, voir plus bas). Avec `@ST1=` ajouté (une copie locale, quelques lignes, non conservée) : se connecte, canal vidéo connecté, résolution 0x0 | même 401 tel que publié ; avec `@ST1=` : `idrac6 mount emu fd.img` le mappe ("Mapped /tmp/fd.img as Floppy", lecteurs CD/DVD et USB de l'iDRAC libres) et le démappe sur Entrée | échoue : `idrac6 mount emu /dev/loop0` dit `opening /dev/loop0: disk image is too small` (il prend la taille dans les métadonnées du fichier, 0 pour un périphérique bloc) ; son README indique que les lecteurs physiques ne sont pas pris en charge | MIT | oui |
| Informatic/idrac-kvmclient | tout système avec Python 3 | échoue : `SSLEOFError [SSL: UNEXPECTED_EOF_WHILE_READING]` quand il ouvre le port vidéo. Il réimplémente JViewer (« iDRACView », la console AMI d'autres contrôleurs Dell) : il attend un jeton et des ports que notre `viewer.jnlp` (celui d'Avocent, `kmport`/`vport`/`user`/`passwd`/`apcp`) n'a pas, et le protocole diffère | aucun | aucun | MIT | oui (avec le jeton d'utilisateur à usage unique du jnlp comme jeton, 5900 pour les deux ports) |
| DomiStyle/docker-idrac6 | conteneur Linux (noVNC sur 5800, VNC sur 5900) | la visionneuse Java de Dell sous Java 8 dans un conteneur, donc comme la première ligne ; il télécharge `avctKVM.jar` et les natives depuis `https://IDRAC/software/`, que notre firmware garde pour cet usage. Vérifié le 2026-12-05 (son master `e54f274`, émulateur, image avec les jars) : les trois jars téléchargés, puis `User login response: 0` | visionneuse de Dell, montage automatique `VIRTUAL_MEDIA` avec xdotool | non | MIT (les jars qu'il télécharge sont ceux de Dell) | oui, sur l'émulateur (05/12/2026) |
| SeineEloquenz/idrac-6-rs (`idrac6-kvm-serve`, `-web`) | Linux (Nix, images OCI) | pont VNC et console web sur APCP ; demande `viewer.jnlp` avec `@ST1=` (donc pas touché par le 401 de la section suivante), sur le port HTTPS 443 seulement (fixé dans son code) | aucun (son README : pas de médias virtuels) | aucun | aucune indiquée dans le dépôt | non (documentation seulement) |

### `viewer.jnlp` et `@ST1=`

Le firmware 2.92 répond 401 à `viewer.jnlp(HOST@0@title@ms)` et 200 à `viewer.jnlp(HOST@0@title@ms@ST1=..)`, avec
le cookie de session et l'en-tête `ST2` dans les deux cas : vérifié sur l'image 2.92 de Dell elle-même dans
l'émulateur (2026-12-05) comme sur la nôtre, c'est donc le gestionnaire de Dell, pas une modification de notre part.
Nos pages et celles de Dell ajoutent toutes deux `@ST1=` ; un client qui l'omet ne peut lancer ni console ni média
virtuel sur la 2.92, avec le firmware de Dell comme avec le nôtre.

### Non fait

- Aucune modification dans ces projets, et rien ne leur a été signalé.
- Médias virtuels de la visionneuse Java de Dell et vmcli de Dell : non lancés.
