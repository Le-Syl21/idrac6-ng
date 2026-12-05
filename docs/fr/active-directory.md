<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../active-directory.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Connexion Active Directory

Vérifiée le 2026-12-04 avec le firmware 2.95 (`work/pkg/fw7`), dans QEMU et sur un R710 de test, contre un
contrôleur de domaine Samba 4.22 jetable (royaume `LAB.TEST`, utilisateurs `alice` dans le groupe `idrac-admins` et `bob` dans
`idrac-readers`). Schéma standard ; le schéma étendu n'a pas été essayé. L'authentification unique (Kerberos, le Negotiate
du navigateur) a été vérifiée le 2026-12-05 dans QEMU seulement : voir « Authentification unique » plus bas.

**Résultat : la connexion Active Directory fonctionne comme dans le firmware de Dell.** Web et SSH, user@domaine et domaine\user,
groupes de rôles et leurs privilèges, LDAPS sur 636 et le catalogue global sur 3269 avec validation des certificats, TLS 1.2.

## Ce qui fait le travail

Le module PAM de Dell `/lib/security/pam_ldap_manager.so` (classe `AVCT_LDAP_Client`), en premier dans `/etc/pam.d/webgui`
et `/etc/pam.d/sshd`, avant `pam_local_manager.so`. Ni le module ni ses bibliothèques ne sont modifiés par nous :
OpenLDAP 2.4 de Dell (`libldap`, `liblber`), cyrus-sasl 2.1.23 et Heimdal restent (`docs/fr/packages.md`, « Laissés »).
Ce qui est à nous sur ce chemin : OpenSSL 1.0.2u au lieu de 1.0.2h (même SONAME), OpenSSH 10 (sshd appelle la même pile
PAM), et les pages web (`admgmt`, `adsummary`, `adtest`, `dirservice`, le champ domaine de la page de connexion).

Le module se lie en tant qu'utilisateur (`user@domain`, liaison simple sur LDAPS) au contrôleur de domaine sur 636, puis
cherche les groupes de l'utilisateur dans le catalogue global sur 3269, et donne les privilèges des groupes de rôles qui
correspondent (nom du groupe et domaine du groupe). Il n'utilise ni 389 ni 3268 pour une connexion ; la page de test les essaie
aussi (comme connexions « non chiffrées ») et les signale en échec quand ils sont fermés, ce qui ne fait pas échouer le test.

## Réglages utilisés

Schéma standard, depuis notre assistant `admgmt` (ce qu'il envoie : `webui/test/qemu.mjs`, étape `adlogin`) :

| Réglage | Valeur |
|---|---|
| Active Directory | activé (`LDAPEnableMode:2`), authentification unique désactivée |
| Nom de domaine utilisateur | `lab.test` |
| Contrôleurs de domaine | adresses données (recherche SRV désactivée) : l'adresse IP du DC |
| Schéma | standard (`ADExtendedSchemaEnabled:2`) |
| Catalogues globaux | adresses données (recherche SRV désactivée) : la même adresse IP |
| Groupe de rôles 1 | `idrac-admins`, domaine `lab.test`, Administrator (511) |
| Groupe de rôles 2 | `idrac-readers`, domaine `lab.test`, Read only (1) |
| Validation des certificats | désactivée, puis activée avec la CA du DC téléversée |

La même chose avec racadm : `cfgActiveDirectory` (`cfgADEnable`, `cfgADType` 2, `cfgADDomainController1`,
`cfgADGlobalCatalog1`, `cfgADCertValidationEnable`) et `cfgStandardSchema -i N` (`cfgSSADRoleGroupName`,
`cfgSSADRoleGroupDomain`, `cfgSSADRoleGroupPrivilege` 0x1ff ou 0x1).

## Résultats

| Vérification | QEMU | R710 de test |
|---|---|---|
| Page de test (`addiag`), alice : ping, DC 1 SSL, GC 1 SSL, authentification, autorisation, tous les privilèges | réussi | réussi |
| Page de test, bob : autorisé, privilèges « Login » seulement | réussi | réussi |
| Page de test, mauvais mot de passe : échec d'authentification, `Invalid credentials ... data 52e` | oui | oui |
| Validation des certificats activée, la CA du DC téléversée | réussi | réussi |
| Connexion web `alice@lab.test`, `ALICE@LAB.TEST`, `lab.test\alice`, `lab.test/alice`, utilisateur + champ domaine | oui | `alice@lab.test`, `lab.test\alice` : oui |
| Connexion web `LAB\alice` (nom NetBIOS), `alice` seul (même avec la liste des domaines utilisateur remplie) | refusée | refusée |
| bob modifie un réglage | refusé : `Insufficient privileges.` | refusé |
| Mauvais mot de passe, utilisateur inconnu, `Administrator` (dans aucun groupe de rôles) | refusé | mauvais mot de passe : refusé |
| SSH `alice@lab.test` : racadm | oui | oui |
| SSH `bob@lab.test` : `racadm getractime` oui, `racadm config` « Insufficient user privileges » | oui | oui |
| SSH mauvais mot de passe | refusé | refusé |
| root local, web et SSH, pendant qu'AD est activé | oui | oui |
| Samba limité à TLS 1.2 seulement (`tls priority = NORMAL:-VERS-ALL:+VERS-TLS1.2`) | fonctionne | fonctionne |

Le client OpenSSL 1.0.2u de l'iDRAC parle TLS 1.2 avec un Samba actuel ; rien de plus ancien n'est nécessaire du côté
de l'annuaire.

## À savoir

- **Le certificat du DC doit nommer l'adresse configurée dans l'iDRAC.** Avec la validation activée, OpenLDAP compare
  l'adresse DC/GC configurée au certificat : avec des adresses IP, le certificat doit les porter comme subjectAltNames
  IP (le certificat que Samba fabrique lui-même ne nomme que `DC1.lab.test`, donc il échoue). Et l'horloge de l'iDRAC
  doit être dans la période de validité de la CA et du certificat du DC : l'iDRAC refuse de téléverser une CA « pas encore
  valide » (`errorX509CertNotYetValid`). Dans QEMU l'horloge démarre en 1970, donc la CA et le certificat du labo sont faits
  valides à partir du 1970-01-01.
- **Les noms de domaine NetBIOS ne sont pas acceptés** (`LAB\alice`) : le domaine doit être le nom DNS (`lab.test\alice` ou
  `alice@lab.test`). La liste des domaines utilisateur ne remplit que les choix de la page de connexion ; un `alice` seul est refusé.
- **SSH avec un mauvais mot de passe d'annuaire ferme la connexion** au lieu de dire « Permission denied » : le
  `pam_auth_status` de Dell laisse passer l'étape auth et l'étape account refuse (« Access denied for user ... by PAM
  account configuration » dans `sshd -d`), et sshd déconnecte alors. La connexion est refusée dans les deux cas ; pour un
  utilisateur local avec un mauvais mot de passe le message est l'habituel « Permission denied ».
- Les clients OpenSSH actuels refusent une barre oblique inverse dans le nom d'utilisateur (« remote username contains invalid characters ») :
  utiliser `alice@lab.test` pour SSH.
- **La page de test garde un ancien résultat pour le certificat.** Une fois qu'elle a réussi la validation du certificat, elle
  signale encore « Passed » après que la CA a été remplacée par une mauvaise, jusqu'au redémarrage de l'iDRAC ; les connexions
  utilisent la nouvelle CA tout de suite (web et SSH refusés), et une mauvaise CA en place dès le début fait échouer le test comme
  il se doit (`certificate verify failed (unable to get local issuer certificate)`). Une fois, plus tôt dans le même démarrage de
  QEMU où une mauvaise CA avait été téléversée après un test réussi, les connexions web ont été acceptées aussi (SSH refusé) ; quatre
  essais ultérieurs ne l'ont plus montré. Le test tourne dans appweb, qui garde le contexte TLS d'OpenLDAP ; le module de Dell et
  OpenLDAP sont inchangés, donc c'est très probablement le comportement de Dell ; non comparé avec l'image de Dell.
- Nos pages ne connaissaient d'abord pas les privilèges d'un utilisateur d'annuaire (elles les lisaient dans la liste des
  utilisateurs locaux) et proposaient tous les boutons. Elles lisent maintenant les privilèges de la session dans le `index.html`
  de Dell, comme le font les pages de Dell (`docs/fr/webui.md`, Privilèges) : bob voit les contrôles grisés et pas de bouton Apply.
  Une écriture que l'iDRAC refuse affiche son message (« The iDRAC refused the request: Insufficient privileges. ») ; avant, son
  élément `errorMsg` faisait croire à la page que le serveur était désynchronisé et l'arrêtait.

## Lancer le test

QEMU a besoin d'un DC joignable depuis l'invité. `qemu/up.sh` et `packages/emu.sh` passent `GUESTFWD` (options
supplémentaires de la seconde carte réseau) à QEMU, par exemple l'adresse invitée 192.168.0.50 vers un DC tournant dans
l'espace de noms réseau du conteneur de l'émulateur :

    GUESTFWD="guestfwd=tcp:192.168.0.50:636-cmd:socat STDIO TCP:127.0.0.1:636,guestfwd=tcp:192.168.0.50:3269-cmd:socat STDIO TCP:127.0.0.1:3269" \
      packages/emu.sh work/pkg/fw7 work/state-pkg/fw7 idrac6-pkg
    docker run -d --name DC --network container:idrac6-pkg --cap-add SYS_ADMIN ...   # a Samba AD DC

guestfwd ne transmet que TCP : pas de DNS (donc recherche SRV désactivée et adresses données) et pas de ping. La page de test
pingue d'abord le DC et s'arrête si cela échoue ; pour elle, ping a été redirigé dans l'invité, jusqu'à son prochain démarrage,
vers la passerelle 192.168.0.2 (une copie de `/bin` avec un script `ping`, montée en bind par-dessus `/bin`). Les connexions ne
pinguent pas. Un conteneur DC qui partage l'espace de noms réseau de l'émulateur doit être redémarré après la recréation du
conteneur de l'émulateur.

Puis l'étape navigateur, qui configure AD depuis nos pages, lance la page de test pour les deux utilisateurs, se connecte avec
chacun, vérifie un mauvais mot de passe et laisse AD désactivé :

    AD_DOMAIN=lab.test AD_DC=192.168.0.50 AD_ADMIN='alice:PASSWORD' AD_READER='bob:PASSWORD' \
      [UP=DIR AD_CA=/up/ca.pem] webui/test/qemu.sh NODE_MODULES idrac6-pkg adlogin

QEMU, 2026-12-04 : 32/32 avec la validation des certificats activée, 31/31 sans.

Sur le R710 de test, le DC était une copie du DC du labo, publiée sur l'adresse LAN du serveur sur 636 et 3269 seulement, avec
un filtre de paquets dans son propre espace de noms réseau qui ne laissait entrer que l'adresse du R710 (les ports publiés par
Docker ne passent pas par le pare-feu de l'hôte). Les vérifications ont été faites par un petit client qui respecte les règles de
`webui/tools/realproxy.py` (POST seulement, une requête à la fois à 1,5 s d'intervalle, chaque réponse vérifiée, déconnexion), mais
avec des écritures : la même écriture que celle de notre page, le téléversement de la CA, la page de test, les connexions. Là, 389 et
3268 étaient rejetés en silence : la page de test attend environ 3 minutes pour chacun avant de continuer (6,5 minutes par test) ;
les refuser, ou les ouvrir, la garde courte. À la fin AD a été remis à ses valeurs précédentes (désactivé) ; la CA du labo reste
téléversée, inutilisée.

## Authentification unique

Vérifiée le 2026-12-05 dans QEMU seulement (images `work/pkg/fw9`, `fw10`, puis l'image 2.95 de ce commit), même DC Samba.
Le R710 de test n'a pas été touché.

**Résultat : l'authentification unique fonctionne dans Chromium et Firefox, avec le ticket dans un cache FILE: ou KCM:, vers nos
pages, avec les groupes de rôles de l'utilisateur.** C'est celle de Dell, côté serveur ; elle n'a jamais eu besoin d'Internet Explorer.

### Comment le firmware de Dell le fait

Rien dans les pages de Dell : le gestionnaire d'authentification du serveur web (`libavctAuth.so`, `AVCTAuthHandlerHandler::doSSOLogin`)
s'en charge quand `cfgADSSOEnable` vaut 1. Une requête sans session pour `/` ou `/index.html` reçoit `301 /ssologin.html` ;
`/ssologin.html` répond `401 WWW-Authenticate: Negotiate` (son corps est le formulaire de connexion AD de Dell). Un navigateur
autorisé à envoyer son ticket pour cet hôte envoie `Authorization: Negotiate <SPNEGO token>` ; `pam_ldap_manager.so` l'accepte avec
le keytab `/etc/certs/krb_keytab` (`gss_accept_sec_context`, utilisateur `alice@LAB.TEST`), puis, pour les groupes de rôles, obtient
son propre ticket depuis le keytab (`krb5_get_init_creds_keytab`) et se lie au DC avec SASL GSSAPI
(`sso_ldap_bind`, service `ldap/<DC name>`). Succès : `302 /index.html?ST1=..,ST2=..` avec le cookie de session, le cadre de Dell.
Échec : `/login.html?ErrorMsg=Single Sign-On failed...  Try normal login.` Le `start.html` et le `ssologin.html` de Dell n'ont pas
de vérification de navigateur pour cela ; `ssoerror.html` (un plug-in IE « Web Login Enablement Control ») n'est pas sur ce chemin.
La page de carte à puce (`sclogin.html`, ActiveX) signe un jeton GSS du même genre (`data/sclogin`, champ `signature`), que ce
firmware ne porte plus.

### Ce que notre firmware ajoute

Trois lignes dans les pages de Dell (`firmware/build.py`, `sso()` et `launch()`) :

- Le cadre `index.html` de Dell, quand il est ouvert au premier niveau avec une session et pas depuis le `/login.html` de Dell,
  passe sa session à nos pages comme le font ses liens de console : `index.htm#/sso?ST1=..&ST2=..`. Nos pages prennent les jetons
  (elles quittent l'adresse tout de suite), lisent le nom de l'utilisateur dans le `title.html` de Dell (`var Username`), les
  privilèges dans `index.html` (`docs/fr/webui.md`, Privilèges), et affichent la page d'accueil. Le `/login.html` de Dell mène
  toujours aux pages de Dell (le chemin vers la mise à jour du firmware).
- `ssologin.html` (vu seulement quand le navigateur n'envoie pas de ticket) et `login.html?ErrorMsg=Single Sign-On...` mènent à
  notre page de connexion, qui dit « Single sign-on failed. Log in with a user name and password. » (La page de connexion de Dell
  affiche son message, puis elle-même à nouveau après 10 s.)
- Notre avis `sclogin.html` dit maintenant qu'une ouverture de session Windows par carte à puce donne un ticket Kerberos, donc
  l'authentification unique laisse entrer cet utilisateur, avec la connexion par carte à puce désactivée sur l'iDRAC (la page de
  démarrage de Dell envoie vers `sclogin.html` tant qu'elle est activée).

### Mise en place

Sur l'annuaire :

- Un compte utilisateur pour l'iDRAC (ici `idrac-http`, mot de passe qui n'expire jamais) avec le SPN `HTTP/<iDRAC FQDN>` et le
  même UPN (`HTTP/idrac.lab.test@LAB.TEST`) : l'iDRAC se connecte avec lui depuis le keytab. Sous Windows c'est ce que règle
  `ktpass -princ HTTP/idrac.lab.test@LAB.TEST -mapuser LAB\idrac-http -crypto AES256-SHA1 -ptype KRB5_NT_PRINCIPAL
  -pass * -out idrac.keytab` (non essayé ici : pas de DC Windows).
- AES pour ce compte (`msDS-SupportedEncryptionTypes` = 24, « This account supports Kerberos AES 256 bit
  encryption »). Sans cela Samba donnait un ticket de service RC4, et un keytab AES seulement échouait avec « Key table entry not
  found » (`-1765328203`).
- Un keytab avec **une seule** clé : le téléversement refuse un keytab qui en a plusieurs (`errorKrbkeytabValidationFailed`) ; une
  clé AES256 (89 octets) ou une clé RC4 a été acceptée. Samba : `samba-tool domain exportkeytab k --principal=HTTP/...`, puis
  `ktutil` (`rkt k`, `delent` les autres, `wkt k1`).

Sur l'iDRAC (page Active Directory, ou racadm) : Active Directory activé (schéma standard et groupes de rôles comme pour les
connexions par mot de passe), le keytab téléversé (étape 1 de l'assistant), l'authentification unique activée (`cfgADSSOEnable 1`),
son nom DNS et son domaine formant le FQDN du SPN (`cfgDNSRacName`, `cfgDNSDomainName`), des serveurs DNS qui connaissent le domaine
(le KDC est trouvé par DNS, le nom du DC pour `ldap/<name>` par son adresse), et une horloge à moins de 5 minutes de celle du DC
(Kerberos). La page de test affiche « Keytab file exists / is valid » et « Getting a ticket (TGT) from the server ».

### Navigateurs

L'iDRAC doit être ouvert par le FQDN de son SPN (`https://idrac.lab.test/`), jamais par son adresse. Le navigateur n'envoie un
ticket qu'aux hôtes auxquels on lui dit de faire confiance :

| Navigateur | Réglage |
|---|---|
| Firefox (Linux, Windows) | `about:config` `network.negotiate-auth.trusted-uris` = `.lab.test` (ou `policies.json` `"Authentication": {"SPNEGO": [".lab.test"]}`) ; testé sous Linux |
| Chromium, Chrome (Linux) | stratégie `AuthServerAllowlist` = `*.lab.test` (`/etc/chromium/policies/managed/*.json`, `/etc/opt/chrome/policies/managed/*.json`) ou `--auth-server-allowlist='*.lab.test'` ; testé avec l'option |
| Edge, Chrome (Windows) | l'iDRAC dans la zone « Intranet local » (Options Internet, ou la GPO « Liste des attributions de sites aux zones », valeur 1), ou la stratégie `AuthServerAllowlist` (`HKLM\SOFTWARE\Policies\Microsoft\Edge`, `...\Google\Chrome`) ; non testé ici |

Sous Linux le ticket vient du cache que remplit `kinit` ou SSSD : `KCM:` (le `sssd_kcm` de SSSD, la valeur par défaut d'un poste
joint à AD avec SSSD) et `FILE:` ont été testés tous les deux ; les navigateurs utilisent le cache par défaut de la bibliothèque
Kerberos de l'utilisateur. Sous Windows le ticket d'ouverture de session est utilisé (SSPI). Sans le réglage, Chromium ne répond
pas au 401 et la page finit sur notre page de connexion avec le message d'échec.

Carte à puce : une ouverture de session Windows par carte à puce, ou `kinit -X X509_user_identity=PKCS11:...` (PKINIT) sous Linux,
donne un ticket normal, donc le même parcours devrait fonctionner ; non testé (pas de carte, pas de PKINIT sur le DC du labo).

### Le labo

guestfwd ne donne à l'invité que TCP, et pas de DNS pour `lab.test`. Ce qui est propre au labo, jusqu'au prochain démarrage de
l'invité sauf mention contraire :

- `/etc/krb5.conf` dans l'invité : `[realms] LAB.TEST = { kdc = tcp/192.168.0.50:88 }` (sans lui, « unable to reach any
  KDC ») ; l'horloge réglée avec `date -u -s` (l'émulateur démarre en 1970) ;
- `192.168.0.50 dc1.lab.test` dans le `/etc/hosts` de l'invité (sur sa flash) : la liaison SASL demande `ldap/<nom de l'adresse
  du DC>` (une première ligne `kerberos.lab.test` à cet endroit a donné « Server (ldap/kerberos.lab.test@LAB.TEST) unknown ») ;
- le KDC voit les requêtes de l'invité venir de 127.0.0.1 (socat) alors que Heimdal 1.2.1 dans l'iDRAC met sa propre adresse dans
  son AS-REQ : le KDC de Samba les refusait (« Request from wrong address », erreur 38) jusqu'à `[kdc] check-ticket-addresses =
  false` dans le `/etc/krb5.conf` du DC. Inutile sans NAT entre l'iDRAC et le DC.

Client : l'image de test `webui/test/sso/Dockerfile` (l'image Playwright avec `krb5-user` et `sssd-kcm`), dans l'espace de noms
réseau de l'émulateur, `127.0.0.1 idrac.lab.test` dans son fichier hosts, `webui/test/sso/krb5.conf`.

    SSO_USERS='alice@LAB.TEST:Administrator:PASSWORD;bob@LAB.TEST:Read only:PASSWORD;carol@LAB.TEST:failed:PASSWORD' \
      webui/test/sso.sh NODE_MODULES idrac6-pkg

L'étape `adlogin` de `qemu.sh` se termine avec Active Directory et l'authentification unique désactivés : réactiver les deux
(`cfgADEnable 1`, `cfgADSSOEnable 1`) avant `sso.sh`, sinon chaque cas attend pour rien. Le « Ping directory server » de la page de
test de l'annuaire a besoin d'une réponse ICMP, que guestfwd (TCP seulement) ne donne pas : dans le labo, le `ping` de l'invité a été
dirigé vers la passerelle slirp jusqu'au prochain démarrage.

QEMU, 2026-12-05 : 13/13, de nouveau sur l'image finale 5205d9e1 (alice Administrator et bob Read only dans les deux navigateurs ;
carol, dans aucun groupe de rôles, refusée avec le message ; KCM: dans les deux navigateurs ; un navigateur non autorisé et pas de
ticket : le message ; le `/login.html` de Dell reste dans les pages de Dell). Chromium a refusé deux fois une réponse du serveur web
de l'iDRAC à `/` (`ERR_INVALID_RESPONSE`) sur environ 40 chargements ; le test recharge une fois de plus et le signale.
