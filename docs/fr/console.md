<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../console.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Console HTML5

`console/` : la page qui remplace le client Java, ses décodeurs, le relais qui tourne sur l'iDRAC, et un
rejoueur pour travailler sur la page sans iDRAC.

- `codec/` : Rust, sans dépendance. DVC (0x81, 0x82, 0x83, 0x8A) et ASPEED (0x86), découpage des messages.
  Issu d'idrac6-rs (MIT), recoupé avec idrac6-modern (MIT) : `console/LICENSES/`.
  Fonctionnalité `encode` : encodeurs pour les tests.
- `web/` : fichiers statiques, sans framework, sans ressource externe. `codec.wasm` est construit, pas commité.
  `console.js` (`mountConsole`) construit la console dans n'importe quel élément : la page autonome (`index.html`,
  `app.js`, pour le rejoueur) ou la page `#/console` des pages web (`webui`). `media.js` : média virtuel. Une ISO est un CD/DVD. Pour une image disque, deux boutons, Floppy et USB storage, montrent le réglage de Dell
  « Floppy emulation » (vmFloppyEmul, `opts.floppy`, lu par les pages web à chaque affichage de la page console). L'autre,
  quand on l'enfonce, est écrit à l'Attach, avant que quoi que ce soit soit attaché, avec la requête du vkvmconfig.html de Dell
  (chaque champ de son formulaire, les autres tels qu'ils viennent d'être lus, `opts.setFloppy`), puis relu ; l'image n'est attachée
  qu'une fois que la liste des lecteurs de l'iDRAC propose ce type (4 disquette, 1 disque USB, comme le montre l'émulateur ; une nouvelle session média après 10 s). Un échec est signalé et
  rien n'est attaché. Les boutons sont désactivés pendant que le disque est attaché et pour un utilisateur sans le droit de
  configurer l'iDRAC.
  `i18n.js` : les textes dans les six langues des pages web.
- `relay/` : `idrac6-relay`, C, OpenSSL 3.5 statique ; tourne sur l'iDRAC (`packages/relay.sh`, ARM926 OABI)
  et sur un PC (`relay/build-host.sh`, avec `--target HOST`).
- `relay-dev/` : rejoueur, sur 127.0.0.1 seulement.
- `test/` : la page dans un vrai navigateur (Playwright).

## Lancer

```sh
console/build.sh                                  # in Docker; builds outside the repository
B=~/.cache/claude-work/i6c-target/relay-dev
$B gen /tmp/i6rec                                 # dvc.i6rec, aspeed.i6rec, reference pictures
$B serve /tmp/i6rec/dvc.i6rec --web console/web   # http://127.0.0.1:8606/
console/test/run.sh NODE_MODULES OUT_DIR [chromium|firefox|webkit]
```

Vérifications Rust, dans un conteneur `rust` : `cargo clippy --workspace --all-targets -- -D warnings` et
`cargo test --workspace` (l'espace de travail active `encode` ; `codec` seul a besoin de `--features encode`).

## Fichier d'enregistrement

`I6REC001` (8 octets), puis pour chaque message : le temps en ms (u64), la longueur (u32), les octets tels que reçus
sur le canal vidéo, en-tête de 8 octets compris. Petit-boutiste. Un fichier coupé au milieu d'un message
est lu jusque-là. `serve --until MS` s'arrête plus tôt, `--speed X` change le rythme.

## Où est le WebSocket, et pourquoi

Sur son propre port, **5901** sauf réglage contraire (voir « Son port » plus bas), servi par `idrac6-relay`, un petit programme C
lancé après appweb (`/etc/sysapps_script/S_7650_idrac6_relay.sh`, appelé depuis `postinit.sh` et `postinit_adv.sh`).
Un processus écoute sur `[::]:PORT` (0.0.0.0 sans IPv6) ; chaque connexion est un enfant forké (environ 4 à la fois, `--max`).

- **Pas à travers appweb sur 443.** appweb 2.4.2 est la version de Dell : ses gestionnaires sont du C++ fermé, et un WebSocket
  a besoin de la socket pendant toute la session. Mettre un frontal à la place d'appweb sur 443 ferait venir chaque requête
  de 127.0.0.1 : le filtre de plage IP et le blocage IP de Dell ne verraient qu'un client, et les pièges du cookie sécurisé
  et de l'hôte virtuel d'appweb (docs/fr/packages.md) reviendraient.
- **TLS** : TLS 1.2 ou 1.3, ECDHE seulement (`ECDHE+CHACHA20:ECDHE+AESGCM`), niveau de sécurité 2 (1 si la clé du
  certificat est plus faible). Pas de DHE, donc pas le « dh key too small » d'appweb. Le certificat et la clé sont ceux
  d'appweb (`/etc/certs/host.cert`, `host.key`), relus à chaque connexion : un nouveau certificat s'applique
  sans redémarrage, et un navigateur qui l'a accepté pour les pages web l'accepte ici (Chrome). Firefox garde les
  exceptions par port : quand la socket ne s'ouvre pas deux fois de suite, la page renvoie vers `https://HOST:PORT/`,
  auquel le relais répond par une courte page ; accepter là-bas, revenir.
- **Autorisation** sans nouveau secret : la page demande à appweb `viewer.jnlp(HOST@0@title@ms@ST1=...)`
  avec le cookie de session et ST2, exactement comme les pages de Dell lancent le client Java, et envoie les deux jetons
  à usage unique qu'il contient comme premier message texte. Le relais se connecte à avct_server avec eux : avct_server
  décide, comme pour Java. Le relais vérifie aussi que `Origin` nomme l'hôte de `Host`.
- **avct_server reste**, sur 127.0.0.1:5900 (port lu avec `aim_config_get_int rp_int_apcp_port` à chaque
  connexion), avec son TLS (`SECLEVEL=0` de ce côté seulement : c'est l'OpenSSL de Dell).
- **Pas Rust** : le noyau (2.6.23) a `CONFIG_AEABI` désactivé, les cibles armv5te de Rust sont EABI.
- **Mémoire** : un processus qui écoute, un par page ; voir « Mesures » plus bas.

## Son port

Un réglage à nous, pas à Dell : « Remote port (WebSocket client) » dans Console/Media > Configuration, à côté du port de
console de Dell, que nos pages appellent maintenant « Remote port (thick client) ». 5901 par défaut.

- **Stocké** dans `/flash/data0/idrac6/relay-port` (une ligne, le nombre), sur la partition flash qui garde les
  réglages à travers les redémarrages et les mises à jour du firmware ; les programmes de Dell ne le lisent pas. Lu par le relais au démarrage et quand on le lui dit.
- **Écrit par le relais**, jamais par appweb : la page de configuration ouvre `wss://HOST:PORT/ws` avec le sous-protocole
  `idrac6-config.v1` et envoie `{"t":"port","port":N}`. Le navigateur envoie avec lui le cookie de session d'appweb (les cookies
  vont à tous les ports d'un hôte). Le relais demande à appweb, sur 127.0.0.1, `/userpriv.jsesp` (une page de Dell qui
  affiche les droits de la session qui la demande) avec ce cookie seulement ; il ne continue que si la réponse est 200 avec
  `CAN_LOGIN = true` et `CAN_CFG_IDRAC = true` (« Configure the iDRAC »). Sinon `{"t":"port","error":"rights"}`.
  Pas de session, une session expirée, ou un utilisateur sans ce droit : refusé (prouvé dans QEMU, utilisateur en lecture seule compris).
  Autres réponses : `dell` (un des ports de Dell), `busy` (impossible d'écouter là), `range`, `write` ; puis
  `{"t":"port","ok":true,"port":N}`, le fichier est écrit (à côté, puis renommé, synchronisé), et le processus qui écoute
  reçoit SIGHUP et écoute sur le nouveau port. Les connexions déjà ouvertes restent.
- **Les ports de Dell jamais pris** : web HTTP et HTTPS, SSH, Telnet, console, syslog distant (`--dell-ports-cmd`, lus
  avec `aim_config_get_int`). Si le port réglé est l'un d'eux ou si on ne peut pas y écouter (RACADM, qui ne connaît rien du
  nôtre, peut y régler SSH), le relais écoute sur le suivant libre, le journalise, et les pages montrent le port utilisé et un
  avertissement. Toutes les 15 s il relit les ports de Dell : un port de Dell réglé sur celui du relais le fait bouger, et il revient
  quand son port est de nouveau libre.
- **Le service qui a perdu la course** : quand RACADM règle un port de Dell sur celui du relais, Dell redémarre ce service
  tout de suite, alors que le relais tient encore le port, et il échoue (vu avec SSH : sshd ne tournait pas). Quand le relais
  quitte le port il lance `S_7650_idrac6_relay.sh moved PORT`, qui redémarre ce service avec le script de Dell lui-même
  (`S_7020_sshd.sh`, `S_7015_telnetd_app.sh`, `S_7600_appweb.sh` ou `S_4000_RemotePresence.sh` avec
  `restart`) si rien n'écoute sur le port. SSH était de retour sur le nouveau port en environ 20 s dans QEMU.
- **Le port utilisé** est écrit dans `/tmp/idrac6-relay.json` (`{"port":A,"configured":C}`), qu'appweb sert comme
  `/public/relay.json` (un lien dans l'image). Nos pages le lisent avant chaque connexion console ou média et sur les
  deux pages de console. Les pages de Dell le lisent aussi : `functions.js` l'ajoute à la liste que compare `ChkUniquePort`, donc
  services.html, vkvmconfig.html et remoteSyslog.html refusent un port égal avec leur habituel « Please enter
  unique port numbers. » (et ldapmgmt.html, qui met le port du serveur LDAP dans la même liste). Quand le fichier
  ne peut pas être lu (relais arrêté), les pages de Dell ne vérifient que leurs propres ports.
- **Nos pages** vérifient le nouveau port contre les six ports de Dell avant d'envoyer ; le port du syslog distant est
  aussi vérifié contre celui du relais. Les autres ports de Dell restent en lecture seule dans nos pages (comme avant), donc ils ne
  peuvent pas y être réglés depuis là.

## Vérifications avant TLS

Pour chaque connexion, avant TLS, le relais lit (`--policy-cmd`) `vkvm_bool_enabled`,
`firewall_bool_net_block_enabled`, `firewall_str_net_block_addr` et `firewall_str_net_block_mask` :

- la console virtuelle désactivée dans les réglages de Dell : chaque connexion fermée, celle du réglage aussi ;
- le filtre de plage IP de Dell activé : un client en dehors est fermé (boucle locale autorisée, clients IPv6 qui ne sont pas IPv4-mapped
  fermés). Dell applique le filtre avec iptables sur chaque port, celui du relais compris (`os` insère
  `iptables -I INPUT 2 -s ! ADDR/MASK -j DROP`) ; la vérification du relais tient quand ces règles sont perdues (prouvé dans QEMU
  avec les règles vidées) ;
- les réglages ne peuvent pas être lus : fermé.

## WebSocket

`wss://HOST:PORT/ws` (`ws:` avec `--plain`, boucle locale seulement), sous-protocole `idrac6-console.v1`,
`idrac6-media.v1` ou `idrac6-config.v1` (le réglage du port, plus haut). Premier message de la page, texte : `{"t":"login","user":TOKEN,"passwd":TOKEN}`
(console, depuis viewer.jnlp) ou `{"t":"login","user":..,"password":..}` (média, identifiants que la session console
a donnés, message 08). `GET /` répond une page qui dit que le certificat est accepté.

### Du relais vers la page

Binaire : octets du canal vidéo tels que reçus. Un message par image est naturel, mais la page
réassemble quelles que soient les coupures. La vidéo envoyée sur le canal de commande (0x86nn) fonctionne de la même façon. Le
relais les transmet dans l'ordre et ne jette rien : les codecs travaillent sur l'image précédente.

Texte : un objet JSON, `t` inconnu ignoré.

| `t` | Autres champs | Signification |
|---|---|---|
| `hello` | `v` : 1, `name` | Premier message. Le nom va dans le titre. |
| `leds` | `num`, `caps`, `scroll` (booléens) | Voyants du clavier du serveur. L'ordre des bits dans 0x8100 diffère entre idrac6-rs (scroll, num, caps) et idrac6-modern (num, caps, scroll, déduit) : le relais décide. |
| `view_only` | `on` | La saisie est refusée (drapeaux de connexion 5 et 6). |
| `power` | `state` (1 allumé ; 0 éteint, vu sur un R710 ; 2 éteint dans idrac6-rs) ou `error` | 0x8430/0x8432/0x8431, et la réponse à une action. |
| `vm` | `user`, `password` | Identifiants du média virtuel (0x8434), après le message 08. |
| `share` | `id`, `user` | Un autre utilisateur demande à partager (0x8401) ; `id: -1` quand la demande est retirée. |
| `end` | `reason`, `retry` | Sur le point de fermer. `retry: false` : la page ne se reconnecte pas d'elle-même. Raisons : `admin`, `reboot`, `local`, `upgrade`, `last`, `exclusive`, `idle` (0x8301, 1 à 7), `login`, `busy`, `denied`, `error`. |

Rien ne vient pour « pas de signal » et autres : c'est le message vidéo 0x85, que le décodeur lit.

### De la page vers le relais

Binaire, gros-boutiste, premier octet = genre. Les champs sont ceux des messages de l'iDRAC.

| Octets | Devient |
|---|---|
| `01 down usage16` | 0x0200 (l'octet de l'iDRAC vaut 0 pour un appui, 1 pour un relâchement) |
| `02 buttons x16 y16 wheel8` | 0x0201, pixels vidéo ; gauche 1, droit 2, milieu 4 ; molette signée, +1 en s'éloignant de l'utilisateur |
| `03 buttons dx16 dy16 wheel8` | 0x0209, signé |
| `04 on` | 0x0208 focus |
| `05` | 0x0301 rafraîchissement de l'écran |
| `06` | Relâcher toutes les touches (réservé ; la page relâche les touches une par une) |
| `07` | 0x0202 origine de la souris, avant les déplacements relatifs |
| `08` | Demander les identifiants du média virtuel (réponse : texte `vm`) |
| `09 action` | 0x0424 alimentation : 1 allumer, 2 éteindre, 3 cycle, 4 réinitialiser, 5 arrêt propre (la page demande d'abord) |
| `0A answer id16` | 0x0413 réponse à une demande de partage : 1 refuser, 2 partager, 3 lecture seule |

Sessions en lecture seule : le relais jette les messages de saisie et d'alimentation.

### WebSocket du média virtuel

Un message binaire = un paquet AVMP (vendor/idrac6-rs/docs/virtual-media.md), dans les deux sens. Le relais ouvre le
canal 2 (TLS anonyme quand le chiffrement du média virtuel est activé), se connecte, puis ne vérifie que le découpage et les
types que la page peut envoyer (512, 528, 529, 544, 768, 1024, 1040, 1056 ; 1 Mio au plus) et envoie les battements de cœur.
La page (`media.js`) fait le reste : liste des lecteurs, CD (blocs de 2048 octets, TOC) ou disque (géométrie tirée du secteur de
démarrage FAT ou du MBR, portée d'idrac6-rs), lectures depuis le `File` avec `slice()`, écritures d'un disque en lecture-écriture
gardées dans la page et enregistrées comme un nouveau fichier à la demande. Detach demande d'abord et libère le lecteur.

### Ce que fait le relais

- Vérifier `Origin` contre son propre hôte, et la session : la page n'envoie pas d'identifiants.
- Quand un WebSocket se ferme, relâcher toutes les touches et tous les boutons qu'il a laissés enfoncés.
- Envoyer lui-même les Video Acks, après que les octets ont été écrits dans le WebSocket, pour qu'un navigateur lent
  ralentisse l'iDRAC. Répondre à 0x84 (activation vidéo, zone, échelle), 0x8201 (rafraîchissement), et maintenir la connexion.
- N'accepter que les messages ci-dessus, à leur longueur exacte (64 octets au plus par message WebSocket).
- Pinguer la page toutes les 20 s, fermer après 60 s de silence ; un maintien de connexion vers avct_server toutes les 10 s.
- Ne lire la vidéo que tant que moins de 1 Mio attend le navigateur.
- Les fichiers de la page sont servis par appweb, depuis `/public/<hash>/console/`, avec la politique dans la page
  (`script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self' wss://*:*` : le port est un réglage).

## Modifications des fichiers de Dell

Celles de la console : `index.html` (une fonction `html5Console`), `vkvm.html` et `sysSummary.jsesp` (leurs appels Launch
ouvrent notre page), `functions.js` (le port du relais dans la vérification des ports uniques), `postinit.sh` et `postinit_adv.sh`
(lancer le relais), et la liste de chiffrements de `appweb.conf.template`. Textes exacts, et toutes les autres modifications de l'image, dans docs/fr/dell-changes.md.
`viewer.jnlp` lui-même est inchangé (les jetons en viennent) ; aucun nom d'utilisateur n'est passé depuis les pages de Dell.

## Limites choisies

Images de plus de 2048 dans l'une ou l'autre direction, messages de plus de 15000 octets : refusés. 4 Mio en file sans
fin d'image, pour chaque codec. Un mauvais message est sauté et la page demande une image complète ; une
mauvaise longueur termine la connexion et elle recommence. Une trappe dans le WebAssembly redémarre le worker.

Le mode texte (0x87 à 0x89) n'est pas décodé, la page le dit. L'original n'a jamais été vu l'envoyer.

## Clavier

Les touches passent par position (`KeyboardEvent.code`), donc la disposition du serveur s'applique. Les répétitions sont laissées au
serveur. Toutes les touches sont relâchées quand l'écran ou la fenêtre perd le focus. Ctrl + Alt + Maj maintenus
ensemble rendent le clavier à la page (pas de piège clavier). Le verrouillage du clavier est demandé en plein
écran, là où le navigateur l'a.

Un seul réglage dans la barre d'outils, la disposition du clavier du serveur, donne les inscriptions du clavier à
l'écran et ce que « Taper un texte » frappe. 46 dispositions (US, britannique, internationale, Dvorak, Colemak, AZERTY
français et ses formes Windows et AFNOR, BÉPO, Ergo‑L, belge, suisses, allemande, nordiques, espagnoles, portugaise et
brésilienne ABNT2, italienne, d'Europe centrale et de l'Est, turques, grecque, cyrilliques, hébreu) :
`console/web/layouts.js`, généré par `console/tools/layouts.py` depuis xkeyboard-config via libxkbcommon, rien n'est
tapé à la main. Windows s'accorde sur les lettres, chiffres et ponctuation ; quelques extras AltGr n'existent que sous
Linux. Les touches mortes sont suivies : un caractère qu'elles composent (â, ñ, ů…) est tapé touche morte puis lettre.
Le verrouillage majuscules côté serveur n'est pas compensé, la page avertit.

Quand le port du relais refuse deux fois la connexion (Firefox garde une exception de certificat par port), la page
arrête d'essayer et montre un bouton qui ouvre la page du relais ; cette page prévient la console (`postMessage`,
autorisé par l'empreinte de son unique script), qui se connecte aussitôt. Revenir sur l'onglet fait aussi un essai.
