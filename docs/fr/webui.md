<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../webui.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Pages web HTML5

`webui/` : les pages de l'interface web de l'iDRAC6 2.92 réécrites en HTML, CSS et modules JS standard.
Même arborescence, onglets, sections, champs et lectures que l'original ; code, formulations et dessins propres.
Pas de framework, pas d'étape de compilation, pas de ressource externe, pas de script en ligne. Les réglages ordinaires peuvent être modifiés.

- `site/js/pages.js` : chaque page sous forme de données (emplacement, lectures, sections, champs, formats, conditions, écriture).
- `site/js/sets.js` : les écritures des pages originales : nom, page, format. Une copie abrégée de `web-forms.csv`.
- `site/js/forms.js` : les pages modifiables : champs dans l'ordre d'envoi, échappement, contrôles, grisage,
  confirmations. `formview.js` : le formulaire à l'écran. Tout autre contrôle est désactivé.
- `site/js/api.js` : les seules requêtes : connexion, get, set, déconnexion, aperçu de la console, liens d'export des journaux, et les jetons de la console
  (GET `viewer.jnlp(HOST@0@idrac@ms@ST1=..)`, comme les pages de Dell ; ST1 est gardé depuis la réponse de connexion).
- `site/js/render.js` dessine les pages, `custom.js` les quelques dessins qui ne sont pas des champs, `fmt.js` les valeurs,
  `xml.js` l'analyse, `fr.js` nos textes français (les textes anglais sont les clés), `own/` nos textes dans les autres langues.
- `langs.js`, `langbar.js`, `help.js` : langues et aide, voir `languages.md`. `search.js` : recherche d'un réglage.
- La console virtuelle est `console/web`, attendue dans `console/` à côté du site, montée dans la page `#/console` (sous
  Console/Média) par `app.js`, gardée pendant un changement de langue, fermée sur une autre page (demandé d'abord si un média virtuel est
  attaché). Les pages de Dell transmettent leur session par `#/console?ST1=..&ST2=..` ; les jetons quittent l'adresse aussitôt.
  Après une authentification unique, le cadre de Dell fait de même avec `#/sso?ST1=..&ST2=..` (le nom de l'utilisateur vient alors du
  `title.html` de Dell), et une authentification ratée aboutit à `#/sso-failed` (docs/fr/active-directory.md, Authentification unique).
  La console a ses propres textes dans les six langues (`console/web/i18n.js`).
- `relayport.js` : le port du relais de la console, lu dans `/public/relay.json` avant chaque connexion, et son réglage,
  envoyé au relais lui-même (docs/fr/console.md, « Son port »). Ligne « Remote port (WebSocket client) » (`custom.js`
  `relayPort`) à côté du port de console de Dell (« Remote port (thick client) ») sur le résumé de la console (port utilisé, avertissement
  quand il a changé) et sur la page de configuration (le réglage, son propre bouton Save, vérifié par rapport aux six ports de Dell ;
  l'utilisateur doit avoir « Configure the iDRAC »).

## Requêtes

POST /data/login, POST /data?get=noms avec un corps vide, GET /data/logout, GET /csvdata?get= pour les
deux journaux, GET /capconsole/scapture0.png pour l'aperçu, GET /public/relay.json (un fichier statique du relais). Une à la fois. Jamais de GET sur /data?get.
`send()` refuse tout le reste. Si le premier nom de la requête n'est pas dans la réponse, ou si une réponse met
plus de 5 minutes, plus rien n'est envoyé. Ne jamais abandonner plus tôt : la réponse arriverait à la requête suivante. Une requête d'une
page quittée est abandonnée si elle n'était pas encore partie. Les noms qui peuvent légitimement ne rien répondre sont demandés derrière `fwVersion`.
Les rafraîchissements automatiques portent `idracAutoRefresh: 1`, comme sur les pages originales, et ne prolongent pas la session.

Les noms modifient la réponse les uns des autres : `user` après un autre nom n'obtient pas de réponse, `user` en premier si (un témoin va donc dans
une requête à lui seul).

L'inventaire est fait à la demande : `GetInv` vide, puis `GetInvConfig` (il lance `hwinvapp` en arrière-plan sur
l'iDRAC, fichiers dans son /tmp, donc à refaire après une réinitialisation), puis `GetInv` quand `Cfg_flag` est positionné ou après une pause de 5, 10, 20,
30 s, pendant 10 minutes au plus ; Stop, Retry, et la fin de la page ou de la session l'arrêtent.

Les réponses ne sont pas toujours du XML valide : `&` et `<` non échappés, caractères de contrôle et racine imbriquée sont
réparés ; HTML et doctypes sont refusés.

## Écritures

`POST /data?set=nom:valeur,...`, corps vide, comme les pages originales (`web-forms.md`). Seulement des noms de `forms.js`, seulement les
caractères que l'échappement laisse passer. Envoyée une fois, jamais renvoyée par la page ; la réponse doit être `status` ok, une réponse avec d'autres
éléments arrête tout. Ensuite les gets de la page, et les valeurs qui diffèrent de ce qui a été envoyé sont signalées (le nom seulement pour
un secret). Une réponse perdue : « may have been saved or not », Apply désactivé jusqu'à un rafraîchissement.

Pages avec Apply : services, serial, terminal, sol, soladv, seladvopt, networkadv, network (groupe IPMI), remotesyslog, lpefdest,
lpefemail, listpef, vkvmconfig, firstboot, powerbudget, identify, vflash (activation), vflashcreate, vflashformat, vflashmanage,
powersupplies, powercontrol, smartcard, dirservice, sshview, worknotes, users (`POST /chuser`). Tous les champs de la page sont
envoyés, les grisés et les verrouillés avec la valeur lue ; un champ verrouillé ne peut qu'être lu (adresses, ports du web,
de SSH, de Telnet et de la console, niveau TLS, plage IP). Si un nom n'a pas obtenu de réponse, ou si une liste verrouillée contient une valeur que la page originale
ne propose pas, rien n'est envoyé. Chaque contrôle n'est activé que pour le privilège que demande la page originale.

Assistants (LDAP générique, Active Directory) : ce qui est saisi passe d'étape en étape ; Next vérifie l'étape comme le fait la page originale ;
Finish, à la dernière étape seulement, vérifie tout le formulaire, liste les erreurs des autres étapes, puis envoie. Le schéma Active Directory
choisit les dernières étapes (`when` d'une étape). LDAP envoie huit requêtes, Active Directory une, dans l'ordre des pages originales
(web-forms.md).

Envois de fichiers : le formulaire multipart de la page originale, vers `/upload/upload.esp?ST1=` ou `/upload/sshkey_upload.esp?ST1=`, avec ses
champs cachés (`caller`, `pageCode`, `pageId`, `pageName`, `index`, puis `userId` là où la page l'a) et le fichier ; au plus
1 Mo, jamais `firmwareUpdate`. La réponse doit être `status` ok sans `statusMessage` ; un code est dit en mots. Certificat utilisateur,
certificat d'AC utilisateur, clés SSH (quatre, chacune un fichier ou un texte collé ; les quatre parties fichier sont toujours envoyées, vides sans fichier, comme
le fait le navigateur), certificat du serveur (puis le `data?set=` vide de la page originale, dont la réponse est vérifiée aussi), certificat d'AC
de l'annuaire et keytab Kerberos (envoyés seuls depuis l'étape 1 des assistants : `upload.esp` ne lit que des fichiers).

Tests d'annuaire : `data?set=addiag(user,password,0)`, la réponse affichée sous forme du tableau de résultats et du journal de la page originale ;
Save as demande `GET /textdata?set=addiag(user,password,1 or 2)` et enregistre le texte. L'utilisateur est encodé comme le fait chaque page
(`escape()` avec la première barre oblique inverse doublée pour Active Directory, `encodeURIComponent` avec ( ) encodées pour LDAP).

Firmware (depuis la 2.95 Build 02) : la page envoie ce qu'envoie le `fwupdate.html` de Dell, dans son ordre. Mise à jour :
`get=fwSemStatus,fwUpdateState`, l'image comme seule partie `firmwareUpdate` de `POST /fwupload/fwupload.esp?ST1=` (réponse
`status` ok, `receivedBytes` au moins égal à la taille du fichier), `set=fwUpdateState:2`, `get=spfwInfo` (1 : un firmware
d'iDRAC, et sa version `spfwVer`), puis après confirmation `set=fwUpdate:1` (0 sans « Préserver la configuration ») et
`set=fwUpdateState:4` (le premier répond `firmwareUpdateStatus` 1 et lance déjà l'écriture sur un vrai R710), et toutes les 2 s `get=fwProgress,fwUpdate,firmwareIntStatus` jusqu'à 100 % ou l'état 7 ; les échecs 8,
9, 10, 12, 13 sont affichés. Retour arrière : `get=fwSemStatus` (la page de Dell envoie d'abord un
`POST /fwupload/fwupload.esp` vide sans jeton, auquel l'iDRAC répond par une redirection vers sa page de connexion : non
envoyé ici),
`get=fwVersion,rollBackfwVersion` (« Not Available » : rien vers quoi revenir), `set=fwUpdateState:3`, puis
`set=fwRollback:1,fwUpdateState:4`, dont la réponse porte `firmwareRollBackStatus` 1. Un fichier qui n'est pas un firmware, une
annulation, la sortie de la page ou la fin de l'écriture rendent le verrou par `POST /data/fwCancel`. Une page ouverte pendant
l'écriture d'une image (état 4 ou 6) en suit la progression ; un autre état resté est remis à 0, comme le fait la page de Dell.
`api.js` ne laisse passer que ces requêtes : une partie, un `.d6` d'au plus 64 Mo, le jeton de la session. Les pages de Dell
sont toujours dans l'image (`/login.html`), avec leur page de mise à jour.

Non fait : l'envoi d'image vFlash (`/vfkupload/vfkupload.vfk`, jusqu'à 4 Go, suivi d'une tâche) et le téléchargement de partition
(`GET /vfkdownload/LABEL.iso`) : la carte émulée n'est pas prise en charge, protégée en écriture et pleine, si bien qu'on ne peut montrer que l'un ou l'autre marche.

Actions (`actions` dans forms.js, un bouton qui envoie une requête à lui seul, puis la page est relue) : partage de fichiers distant
Connect (utilisateur, mot de passe, image, `remoteFileshrAction:1`) et Disconnect (demandé d'abord ; ensuite `remoteFileshrDisconnectStatus` est
lu toutes les 2 s tant qu'il vaut 1, 60 s au plus), vFlash Initialise (demandé d'abord, seulement quand la carte est activée). Create empty
partition et Format envoient les champs de la page originale suivis de l'action (`vfkEmptPartCreate:1`, `vfkPartFormat:1`,
Format demandé d'abord) ; un `vfkLibStatus` autre que 0 est affiché comme un refus. Rien de cela n'a été essayé sur une vraie carte ni un vrai partage.

Confirmation, Cancel par défaut : serveur web ou SSH désactivé, Telnet, SNMP ou IPMI sur LAN activé, console désactivée, session vFlash coupée, toute
modification de la page réseau (l'interface peut redémarrer).

Plus strict que l'original : un délai vide est refusé ; détacher le média virtuel alors qu'un partage distant est peut-être connecté est
refusé (l'original coupe d'abord le partage). Plus large : un port syslog hexadécimal (une erreur de script arrête là la page originale).

`serve.py` accepte des sets sur les données de test (en mémoire) et, avec `--proxy --writes`, vers l'émulateur, pour les noms de `SETTABLE`.
Sans `--writes`, et toujours derrière `realproxy.py`, un set est refusé : la page dit que rien n'a été envoyé.

Dans QEMU (2026-12-04, `webui/test/qemu.sh`), toutes les autres écritures ont été faites depuis ces pages et relues sur nos pages et avec
`racadm getconfig` dans l'invité, puis restaurées : les actions, utilisateurs, carte à puce, commutateur d'annuaire, les deux assistants, traps, les
tests d'annuaire, les envois de fichiers (certificats d'un utilisateur affichés de nouveau, clés SSH affichées puis retirées, certificat du serveur refusé quand
il ne répond pas au CSR et servi par le serveur web quand il y répond, certificat d'AC, keytab bonne et mauvaise), le CSR.
Avec un contrôleur de domaine Samba (étape `adlogin`, `docs/fr/active-directory.md`) : l'assistant Active Directory, la page de test avec de vrais
utilisateurs d'annuaire, leurs connexions et privilèges. Un set que l'iDRAC refuse (`<status>error</status><errorMsg>`, un utilisateur d'annuaire sans
le droit) est affiché comme le refus de l'iDRAC, non comme un serveur désynchronisé.

Dans QEMU (2026-12-03), les 16 pages : modifiées, appliquées, relues, restaurées par ces pages, rien n'est resté différent. Chaque requête
est celle que la page originale construit pour la même modification, capturée dans cette page sans être envoyée : identiques, sauf network
(dont la liste modifiée y avait gardé sa valeur) et le port syslog (`0x602`, impossible dans l'original).
La fin des connexions après un Apply de la page console n'a pas été revue. Non essayé dans QEMU : serveur web ou SSH désactivé, IPMI sur
LAN activé, état d'attachement, périphérique de démarrage vFlash, plafond de puissance d'une plage réelle.

## Privilèges

Les privilèges de la session sont lus là où les pages de Dell les lisent : la page cadre de Dell `index.html` (ESP, gardée dans l'image)
écrit `CAN_LOGIN ... CAN_EXE_DIAGS = true;` depuis `session[...]` dans son script, et chaque page de Dell interroge `top.CAN_*`.
Après la connexion, les pages font une fois GET `/index.html?ST1=` et lisent ces lignes comme du texte (bits du `userpriv.jsesp` de Dell : 1 connexion,
2 configurer l'iDRAC, 4 configurer les utilisateurs, 8 effacer les journaux, 16 contrôle du serveur, 32 console virtuelle, 64 média virtuel, 128 tester
les alertes, 256 diagnostics). Cela marche aussi bien pour les utilisateurs locaux que pour ceux de l'annuaire. Si la page ne peut pas être lue (`realproxy.py` la refuse),
la ligne de l'utilisateur dans `user` est utilisée, puis rien (tout est proposé ; l'iDRAC refuse ce qui n'est pas permis, et son
`errorMsg` est affiché).

Ce que chaque privilège conditionne suit les pages de Dell : là où Dell désactive les contrôles (`if (!top.CAN_CFG_IDRAC) ... disabled =
true`), ils sont grisés ; là où le serveur de Dell omet un bouton (`<% if (session["configureDRAC"] == 1) %>` autour d'Apply, Clear
log, le Terminate des sessions), il est omis ; ce que l'arborescence et la barre d'onglets de Dell omettent reste omis : la console virtuelle (32),
la mise à jour du firmware (2), la console de diagnostic (256), la page « Virtual console and virtual media » sans 32 ni 64
(`lsnb.html`), les tableaux console et média de la configuration de la console (`vkvmconfig.html`). Les numéros des utilisateurs ne sont des
liens qu'avec 4 (`userlist.html`). Les boutons de test des alertes demandent 128, l'alimentation 16, les pages vFlash 64.

Vérifié par `test/ui.mjs` sur les données de test (utilisateur `reader`, Login seulement, absent de la liste des utilisateurs) et par l'étape `rights` de
`test/qemu.sh` dans QEMU : root, un administrateur et un lecteur Active Directory, un Operator local et un utilisateur local avec Login et
Clear logs.

Navigateurs : `test/compat.sh` exécute connexion, console, média virtuel et envois de fichiers dans Chromium et Firefox sur l'émulateur ;
résultats et autres clients dans docs/fr/compatibility.md.

## Différences avec l'original

- Non reproduits : envoi d'image vFlash et téléchargement de partition (voir Écritures).
- Les domaines utilisateur Active Directory sont un champ texte, un par ligne, au lieu d'une liste avec Add, Edit et Delete ; mêmes contrôles.
- Les groupes de rôles des assistants sont des étapes à part après le tableau des groupes, et non des pages ouvertes depuis celui-ci ; une étape de groupe n'est vérifiée par Next
  que si l'un de ses champs a été modifié (l'original vérifie le groupe dont la page a été ouverte).
- Les secrets que l'iDRAC renvoie en clair (`ipmiKey`, `snmpCommunity`, `snmpCommunityServices`, `xGLBindPwd`) sont des
  champs mot de passe avec un bouton Show, masqués de nouveau à chaque dessin, non remplis par le navigateur, jamais stockés.
- Pas de logo. Sans les packs de langue : anglais et français, pas d'aide.
- La liste des domaines Active Directory est écrite dans la page de connexion par l'iDRAC : ici un champ texte.
- Les droits viennent de l'`index.html` de Dell (voir Privilèges) ; sans lui, de la ligne de l'utilisateur dans `user` (un utilisateur d'annuaire voit alors tous les onglets).
- Les nœuds LCD, surveillance de l'alimentation et supports amovibles sont toujours dans l'arborescence (l'original décide côté serveur).
- Le nom de la dernière image de plantage n'est que dans la page côté serveur : non affiché.
- `vmStart`, `captureFile` (fichiers de lancement Java) et le téléchargement du CSR sont des réponses brutes via /data et
  cassent l'ordre des réponses : laissés de côté. De même les noms `KMC`.
- Le graphique est un SVG accompagné d'un tableau.

## Attente

Rien pendant 300 ms, puis une barre sous les onglets ; le premier chargement d'une page montre la forme de ses tableaux ; un rafraîchissement garde
les anciennes valeurs, atténuées. Anneau (SVG) sur les zones vides, dans le bouton de rafraîchissement et à la connexion. L'inventaire montre ce qui
est en cours, la tentative et le temps. Un seul texte d'état, non répété par les rafraîchissements automatiques ; le mouvement réduit et les couleurs
forcées sont pris en compte.

## En-tête

Le logo et le titre mènent au résumé du système. Le thème est un seul bouton qui passe en clair, en sombre, puis au
choix du système (soleil, lune, cercle à moitié plein) ; son info-bulle et son `aria-label` disent ce qui est affiché et ce que fait un clic.
Le choix est gardé dans le navigateur.

## Recherche

Champ dans l'en-tête (un bouton sous 1000 px), `/` ou Ctrl+K hors des champs. Combobox avec une liste : flèches, Entrée, Échap
(la liste, puis le champ), compte dans un texte d'état. `search.js` construit l'index à la première lettre tapée, depuis `pages.js` et les
libellés des dessins (`LABELS` dans `custom.js`, les mêmes constantes que les dessins) : onglets, pages, sections, champs, colonnes,
choix, boutons, noms de données (`snmpCommunity`). Aucune requête, et aucune valeur n'y figure jamais. Une page est omise quand l'arborescence ne
la montre pas (droit, Express).

Mots dans n'importe quel ordre, dans la langue courante et en anglais, sans casse ni accents ; débuts de mots d'abord, puis
parties (japonais et chinois : parties). Au moins un mot doit être dans le libellé, un nom de données ou un synonyme ; les autres peuvent être dans
le chemin. `SYNONYMS` : une courte liste par identifiant de page ou libellé anglais. Les contrôles passent avant les valeurs seulement lues. 60 au plus.
Pages d'aide : groupe à part, par leurs titres, qui sont dans `langpack/index.json.gz`, si bien que rien n'est chargé pour cela.

Un choix passe par `location.hash` comme n'importe quel lien ; sur la page ouverte rien n'est relu. `View.drawn` donne
l'élément de chaque partie de la définition : `locate()` trouve la ligne, fait défiler, lui donne le focus et la marque pendant 3 secondes.
Les assistants s'ouvrent à leur étape. Les pages d'un utilisateur mènent à la liste (« Choose a user first. »). Une ligne qui n'est pas dessinée (son `show`,
un droit, un inventaire vide) : la section, ou le titre, et « This setting is not shown on this machine. ».

## Lancer et vérifier

    python3 webui/tools/serve.py                # fixtures, http://127.0.0.1:8610/, demo / demo
    python3 webui/tools/serve.py --proxy 8443   # inside the container of the emulator; --writes: also the sets
    node webui/tools/coverage.mjs               # original pages, gets and sets against ours
    node webui/tools/names.mjs >names        # names of the pages, for:
    python3 webui/tools/realproxy.py ACCESS names OUTDIR   # a real iDRAC, reads only, http://127.0.0.1:8611/
    python3 -B webui/test/realproxy.py       # its rules, with a false iDRAC
    webui/test/run.sh NODE_MODULES [SHOTS]      # browser test (Playwright container)

`coverage.mjs` a besoin de `work/webapi.json` (`tools/webapi_inventory.py`) et d'un Node qui lit les `.js` comme des modules :
22.7 ou plus récent. `test/live.mjs` lit toutes les pages de l'émulateur à travers le proxy. `fixtures/demo.json` est synthétique.

Chaque langue des packs est testée quand `work/langpack` est présent ; `PACKS=no webui/test/run.sh ...` s'en passe. Parties :
`TESTS="index search ui sets"`.

`realproxy.py` envoie la connexion, la déconnexion et les gets de la liste, un à la fois à 1,5 s d'intervalle, chacun suivi d'un témoin
seul (`fwVersion` et `pwState` en alternance), et s'arrête définitivement au premier témoin ou statut faux.

Sur un vrai R510 en service (2026-12-03) : les 69 pages ont toutes été lues et comparées aux réponses brutes, les dernières
sslview, usercertview, usercaview, sshview, sessions, et les pages Active Directory et LDAP avec `ad_certificate`. Ce
certificat, les certificats utilisateur et d'AC et les clés SSH y étaient vides : leur forme remplie n'est pas vérifiée sur le matériel.
Non demandés : les commandes de diagnostic, l'aperçu de la console, les exports de journaux et les boutons de lecture (`fwProgress`, `fwUpdate`,
`rollBackfwVersion`, `remoteFileshrDisconnectStatus`). `IdentifyEnable`, `IdentifyTimeout`, `fwSemStatus`,
`remoteFileshrUser` et `remoteFileshrPwd` n'obtiennent de réponse de rien ; `spfwVer` est un reste de mémoire quand `spfwInfo` vaut 0.

## Démo

`docs/demo/` est une démo statique de ces pages et de la console, servie par GitHub Pages (bouton « Essayer la démo » du site).
`python3 webui/tools/build_demo.py` la fabrique à partir de `site/`, `console/web/` et `webui/demo/` ; le relancer après un
changement de l'un d'eux et committer sa sortie. La construction du firmware ne prend jamais `webui/demo/`.

- `demo/backend.js` répond dans le navigateur aux requêtes d'`api.js` à partir de `fixtures/demo.json`, comme `serve.py --fixtures`
  (connexion demo / demo, ou reader / reader pour le seul droit de lecture) ; la copie d'`api.js` l'appelle à la place de `fetch`.
  Les écritures changent les réponses en mémoire jusqu'au rechargement de la page ; l'alimentation et les réinitialisations ne changent rien d'autre.
- `demo/console-server.js` est donné à la console par son option `socket` (`console.js`) : un objet qui se comporte comme le
  WebSocket et joue un serveur Debian en mode texte, 80 x 25, avec une connexion, quelques commandes, un écran de BIOS à la mise
  sous tension, à la réinitialisation et à Ctrl + Alt + Suppr, et pas d'image une fois éteint. Les touches arrivent comme la console
  les envoie (usages HID) ; les caractères sont retrouvés avec `strokes()` de `keys.js` inversé, touches mortes comprises, dans la
  disposition du serveur (celle de « Taper un texte », sinon les légendes des touches). Son écran part, en JSON, vers le
  `decoder-worker.js` de la démo (`demo/screen-worker.js`), qui le dessine en 720 x 400 avec les messages du vrai. Pas de média virtuel dans la démo.
- `demo/demo.js` et `demo.css` : le bandeau et la connexion pré-remplie. La page porte une politique qui ne la laisse joindre que ses propres fichiers.
