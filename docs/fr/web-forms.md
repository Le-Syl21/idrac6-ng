<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../web-forms.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Ce qu'envoient les formulaires originaux

`web-forms.csv` (dans `docs/`) : une ligne par écriture de `webui/site/js/sets.js`, avec la page qui l'envoie, le champ, la valeur et
ses limites. 2.92, 2026-12-03. Les limites sont celles de la page elle-même ; ce que vérifie l'iDRAC n'a pas été examiné.

## Méthode

- Lecture du HTML et des scripts des pages dans `usr/local/www`.
- Dans l'émulateur, les propres pages de Dell dans Chromium (Playwright), connexion normale avec le compte du labo : modifier les champs,
  Apply, enregistrer la requête, rouvrir la page et comparer son formulaire, remettre les premières valeurs, comparer de nouveau.
  Chromium ne sait pas faire le TLS de l'iDRAC : ses requêtes ont été passées, une à la fois, à un client Node aux anciens réglages.

Les vieilles pages fonctionnent sans modification dans un Chromium actuel.

## Règles communes

- `POST /data?set=nom:valeur,nom:valeur,...` : tout dans l'URL, corps vide, `Content-Type:
  application/x-www-form-urlencoded`, l'en-tête ST2 et le cookie de session. Réponse `<root><status>ok</status></root>`.
  Ensuite la page fait son get habituel.
- Apply envoie chaque champ de la page, modifié ou non, dans l'ordre de la liste de la page. Les champs grisés sont envoyés aussi,
  avec la valeur affichée. Les champs seulement affichés ne le sont pas.
- Texte : la barre oblique inverse d'abord, puis une barre oblique inverse devant chacun de `: , ( ) = & ?`, puis `encodeURIComponent`. Une barre
  oblique inverse est donc doublée. Case à cocher : 1 ou 0. Liste : valeur de l'option, vide si aucune. Bouton radio : valeur, vide si aucune.
- Les formulaires fonction (`PutWorkNotes`, `serverCSR`, et le corps de `/chuser`) utilisent un autre échappement : barre oblique inverse doublée, puis chacun de
  `@ ( ) , : ? = & # + backtick { } | ; < >` et l'espace devient `@0` suivi de deux chiffres hexadécimaux ; `encodeURIComponent` par-dessus, sauf pour `/chuser`.
- Les nombres peuvent être saisis en décimal ou en hexadécimal `0x` et sont envoyés tels que saisis (la page ne convertit que pour vérifier, sauf
  `xGLServerPort`). Les ports acceptent aussi un 0 initial comme octal.
- Les pages avec un port lisent `kvmPort`, `webHTTPPort`, `webHTTPSPort`, `sshPort`, `telnetPort`, `remoteSyslogPort` et refusent deux
  ports égaux. Elles n'envoient que ceux pour lesquels elles ont un champ. `xGLServerPort` échappe en pratique à ce contrôle.
- ASCII imprimable : 33 à 126, avec ou sans espace. IPv4 : premier octet de 1 à 223 mais pas 127, dernier octet de 1 à 254.

## Cas particuliers

- **Network** : tout à la fois, si bien qu'un changement de nom d'hôte renvoie les adresses. `totalSharedLOMs` (premier de la liste) n'est pas
  envoyé. `scEnabled` est renvoyé, comme par les pages serial et services.
- **Smart card** : sauf si l'utilisateur annule la confirmation, `ipmiLAN:0,racSerialEnabled:0` est ajouté, même quand la liste est sur
  Disabled (pas de confirmation alors) : tout Apply de cette page désactive les deux.
- **Serial** : la page soumet aussi son formulaire de façon native (elle se recharge) juste avant d'envoyer le set.
- **Traps SNMP** : `lpefdest.html` envoie la communauté puis les quatre paires IPv4 et les quatre paires IPv6, l'adresse d'abord, puis l'indicateur.
  `platTrapDest.html` envoie une paire. IPv4 n'est pas échappé, IPv6 l'est. Le test numérote les destinations IPv6 de 5 à 8.
- **E-mail** : serveur, puis indicateur, adresse, description de chacune des quatre.
- **Événements de la plate-forme** : `setAllPEFalerts:n,setPEF(number,action,alert,...)`, chaque événement dans un seul appel, virgules non échappées. Les codes d'action dans
  le CSV ne sont pas les valeurs des boutons radio.
- **Budget de puissance** : la désactivation est `pbtEnabled:0,` avec une virgule finale, sans le seuil.
- **Console** : `kvmPort` figure deux fois dans la requête (liste de la page et liste de contrôle des ports), même valeur. Changer l'état d'attachement relit d'abord la page pour `vfkEnable`.
- **Annuaire** : un seul commutateur, `LDAPEnableMode`, pour trois pages ; rien n'envoie `xLDAPEnableMode`. La page AD envoie tous ses
  champs dans une seule requête ; les noms sans élément de formulaire (les 40 domaines, les trois paires radio, et `ad_certificate`, qui
  n'est qu'affiché) sortent avec le domaine suivant de la liste, ou vides ; `ad_certificate:` est donc envoyé vide, et les paires radio
  sont répétées avec leur valeur à la fin. Les domaines ne sont pas échappés. La page LDAP envoie huit requêtes, l'une après l'autre : serveur, filtre, les cinq
  noms de groupe, puis le reste.
- **Utilisateur** : pas un set : `POST /chuser`, valeur dans le corps. Le champ mot de passe est toujours là, vide quand il n'est pas modifié.
- **Clés SSH** : `user_sshkey_rmv_idx` va toujours avec `user_sshkey_rmv`, inconnu de sets.js.
- **vFlash** : plusieurs noms ensemble, l'action en dernier (`vfkEmptPartCreate:1`, `vfkPartFormat:1`) ; des masques pour l'attachement,
  le détachement et la protection en écriture, un simple nombre pour la suppression. Les réponses portent `vfkLibStatus` ; les longues tâches sont suivies avec `vfkJobId(n)`.
- **CSR** : une navigation, donc un GET, sur `/bindata?set=serverCSR(...)`, auquel le fichier répond. Les tests des annuaires se terminent par `/textdata?set=addiag(...)`.
- **Envois de fichiers** : formulaire multipart vers une adresse `.esp` avec le jeton ST1 en paramètre, réponse dans un cadre caché.
- **Firmware** : une séquence de `fwUpdateState`, `fwUpdate` ou `fwRollback`, voir le CSV.

## Résultats

275 noms : 216 observés dans QEMU, 58 tirés du source des pages, 1 qu'aucune page n'envoie (`xLDAPEnableMode`). Les 100 premiers ont été
vus le 2026-12-03 (63 modifiés et relus, 2 sur la page identify, qui ne relit rien, 35 envoyés avec leur valeur courante
seulement) ; les autres le 2026-12-04, envoyés depuis nos pages et relus sur nos pages et avec `racadm getconfig` dans l'invité (le
CSV dit lesquels n'ont été envoyés qu'avec leur valeur courante). `ad_certificate`, dans la requête Active Directory sans valeur, est
ignoré par l'iDRAC : le certificat est resté.
Les nombres écrits en hexadécimal sont relus en décimal (`0x384` comme 900). Toutes les lectures concordaient avec ce qui avait été envoyé, à une
exception près : `bootonceEnabled:1` relu 0 après la première modification de la console, 1 après la seconde.

Après le premier Apply de la page console (4 sessions à 2, vidéo locale désactivée, émulation disquette et démarrage unique activés), le serveur web
a abandonné les connexions pendant environ une minute puis est revenu, lent au début ; une modification des réglages de chiffrement et de greffon ne l'a pas fait. Cause non examinée.

## Différences avec sets.js

- `ADExtendedSchemaEnabled` : 1 ou 2, pas 1 ou 0. `LDAPEnableMode` remplace `xLDAPEnableMode`, jamais envoyé.
- `psRedundancyPolicySet` : 1, 2, 4 ou 8. `resetEntity` : 1 ou 2. `remoteFileshrAction` : 1 ou 0. Les trois commutateurs SRV : 0 ou 1.
- `vfkPartAttach`, `Detach`, `ReadOnly`, `ReadWrite` : masques de bits. `user_sshkey_rmv_idx` est l'utilisateur, les clés sont dans `user_sshkey_rmv`, absent.
- `fwUpdateState` : les pages envoient 0, 2, 3, 4, 6. `firstBootDevice` aussi au-dessus de 16 (vFlash).
- `scEnabled` : 0, 1 ou 2. `serverCSR` : sept arguments, sur /bindata. `upload:vflashdownload` et lui sont des requêtes GET.
- `ADGroupNPriv`, `xGLGroupNPriv` : sommes décimales, pas du texte. `snmpCommunity` : 18 au plus, `pm_str_email_server_address` : 50 au plus.
- `IdentifyTimeout` : 0 à 255. `setPEF` et `setAllPEFalerts` vont ensemble. `xGLServer` est une liste avec des virgules échappées.

## Non vérifié

Non soumis dans QEMU : la page réseau (l'interface peut redémarrer ; adresses, DNS, VLAN, carte réseau), IPMI sur LAN et sa clé,
le partage de fichiers distant (pas de partage), vFlash (la carte émulée n'est pas prise en charge, protégée en écriture et pleine : partitions, envoi
et téléchargement d'image), la politique des alimentations (pas d'alimentation dans l'émulateur), le seuil de puissance (limites 0), la mise à jour
et le retour arrière du firmware (faits sur la page de Dell, jamais dans un émulateur). La réinitialisation de l'iDRAC a été lancée avec l'étape `reset` de `qemu.sh` (de retour après 71 s).
L'effet d'un réglage n'a pas été examiné, seulement ce que sa page relit (et racadm). Un firmware, un compte, des pages en
anglais ; pas de serveur d'annuaire, si bien que les tests d'annuaire finissent en échec, et pas de serveur de courrier.
