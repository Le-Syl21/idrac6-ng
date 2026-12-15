<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../rollback.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Le retour au firmware de Dell

Ce qui a été prouvé ici l'a été dans QEMU (docs/fr/qemu.md), avec les pages et commandes normales, sur un état
jetable. U-Boot ne tourne pas dans l'émulateur ; voir la dernière section pour le premier essai sur un vrai iDRAC6.

Le fichier de Dell : `firmimg.d6` de la 2.92 build 5, 56831032 octets, absent de ce dépôt. Le vérifier avant toute
chose :

    f3c0ef5f2cf522841922334dca9b3fe92066d9dca621984c6e213aa151a38093  firmimg.d6

En garder une copie, ainsi que des réglages, en dehors du serveur. Notre image affiche 2.95 (Build 02) et garde le noyau
et le U-Boot de Dell, octet pour octet ; `firmware/verify.py` le vérifie. L'iDRAC garde deux firmwares (noyau et système de
fichiers racine) ; une mise à jour écrit celui en attente et le rend actif, si bien que le précédent reste jusqu'à la
mise à jour suivante.

| Voie de retour | Nécessite | Prouvé dans QEMU | Non prouvé |
|---|---|---|---|
| 1. Page de mise à jour de Dell, dans notre image | notre image démarre, connexion web | tout, partition écrite et activée | son démarrage par U-Boot |
| 2. Bouton Rollback de cette page | la même chose, et le firmware de Dell encore en attente | tout, partition active basculée | son démarrage par U-Boot |
| 3. `racadm fwupdate` par SSH | connexion SSH, un serveur TFTP pour une mise à jour | la commande s'exécute et affiche l'aide et l'état | mise à jour et retour arrière par cette commande |
| 4. Le repli propre à U-Boot | rien | rien | tout |
| 5. Récupération U-Boot par la liaison série et TFTP | console série de l'iDRAC, serveur TFTP | rien | tout |

## 1. La page de mise à jour de Dell

1. Ouvrir `https://IDRAC/login.html` (nos pages sont ailleurs, celles de Dell gardent leur nom) et se connecter.
2. Remote Access, iDRAC6, Update (ou `fwupdate.html`) : choisir le `firmimg.d6` de Dell, Upload. Il va dans
   `/mnt/scratchpad`, qui a 58,5 Mo ; environ une minute dans l'émulateur.
3. La page affiche la version actuelle et la nouvelle, 2.95 (Build 02) et 2.92 (Build 05). Laisser « Preserve Configuration »
   cochée, Next, confirmer.
4. Environ 3,5 minutes dans l'émulateur (la page avertit de ne pas l'interrompre). L'iDRAC redémarre.
   Ne pas fermer le navigateur entre le téléversement et Next : la page reste alors verrouillée (la mise à jour
   appartient à cette session) ; sur le banc, un redémarrage de l'iDRAC l'a libérée.

Prouvé : depuis notre image, les partitions en attente ayant d'abord été vidées, le noyau et le système de fichiers
racine de Dell se retrouvent octet pour octet dans les partitions en attente, et le drapeau actif de la table des
partitions est passé sur elles. De même dans l'autre sens, de la 2.92 de Dell vers notre image. Flash SPI avec U-Boot :
inchangée (la mise à jour n'a pas touché ses 142904 octets).

## 2. Le bouton Rollback

Même page, Rollback, Next, confirmer. Il déplace le drapeau actif sur les autres partitions et redémarre, en quelques
secondes. Il faut que l'autre firmware soit présent : après une mise à jour de celui de Dell vers le nôtre, c'est celui
de Dell. Après deux mises à jour successives vers le nôtre, c'est le nôtre : utiliser alors la voie 1.

## 3. racadm par SSH

    racadm fwupdate -s                                    # status
    racadm fwupdate -g -u -a TFTP-SERVER -d PATH          # update; firmimg.d6 in PATH (renommer idrac6-ng-VERSION.d6)
    racadm fwupdate -r                                    # rollback

Dans notre image, la commande démarre avec nos bibliothèques, affiche l'aide de Dell et répond « not currently in
progress ». `idrac_fwtool` sans arguments se termine par « Segmentation fault », dans le firmware de Dell comme dans le
nôtre (il n'a pas de texte d'usage) ; il n'a pas été utilisé. Le réseau émulé n'atteint aucun serveur TFTP : la mise à
jour par cette voie n'est pas prouvée.

Sur les premiers firmwares d'iDRAC6 (le 1.98 par exemple), le client TFTP s'arrête après quelques mégaoctets.
[idrac6-tftp-workaround](https://github.com/VaylenGit/idrac6-tftp-workaround) flashe alors le même `.d6` en HTTPS, par
le téléversement de la voie 1, depuis un script Python.

## 4 et 5. U-Boot

Rien de cela ne peut être prouvé : l'émulateur démarre lui-même le noyau, et le U-Boot de Dell n'y affiche rien (essayé
comme ROM de démarrage, comme noyau, et sans l'un ni l'autre). D'après les seuls textes contenus dans U-Boot 1.2.0
(Avocent 1.13.8) : il vérifie le CRC de l'en-tête, du noyau et du système de fichiers racine, il a un menu « Firmware
Recovery Option » (« TFTP Server IP Address », « Bypass Firmware Recovery »), son adresse par défaut est 192.168.0.120
et son serveur TFTP 192.168.0.100 (masque 255.255.255.0), console à 115200 bauds. S'il se replie de lui-même, quand, et
quels fichiers il demande, n'est pas connu ici. Pour y être prêt : la console série de l'iDRAC6 sur la carte (voir
docs/fr/hardware.md), un serveur TFTP avec le `firmimg.d6` de Dell à cette adresse, et aucune autre machine avec ces
adresses sur le réseau.

Une carte dont l'iDRAC6 ne démarre pas du tout fonctionne toujours comme serveur ; une image de remplacement de la carte
SD/eMMC n'est pas couverte ici.

## Réglages

Un état, quatre démarrages : Dell 2.92, le nôtre, Dell 2.92, le nôtre. Modifiés sous celui de Dell : délais d'inactivité
SSH et web, communauté SNMP, nombre de blocages, domaine DNS, destinataire e-mail, alerte sur le LAN, un troisième
utilisateur avec mot de passe, une clé SSH RSA. Modifiés sous le nôtre : les deux délais, la communauté, la fenêtre de
blocage, le nom du RAC, un deuxième destinataire e-mail, un quatrième utilisateur, Telnet activé puis désactivé.

- `racadm getconfig` de chaque groupe donne le même texte avant et après chaque changement de firmware, à un horodatage
  près.
- Root, et les utilisateurs créés sous l'un ou l'autre firmware, se connectent avec leur mot de passe sur le web sous les
  deux ; en SSH avec root et l'utilisateur créé sous celui de Dell ; un mauvais mot de passe est refusé sous les deux.
  La clé RSA créée sous celui de Dell fonctionne sous les deux, et après l'aller-retour.
- Les clés d'hôte RSA, ECDSA et Ed25519 restent les mêmes. La clé DSA est supprimée par notre image (OpenSSH 10 n'a pas
  de DSA) et le firmware de Dell en crée une nouvelle : seul un client très ancien qui a épinglé la clé DSA voit un
  changement.
- Console du firmware de Dell après le nôtre, comparée à son propre premier démarrage : aucune nouvelle erreur, hormis
  « Failed to get image info for index » et un umount de `/tmp/LCL` (images du Lifecycle Controller, absentes dans
  l'émulateur).

Ce que le nôtre laisse sur la flash pour le firmware de Dell : `/flash/data0/etc/random-seed` (512 octets, mode 600 ;
celui de Dell l'ignore), `sshd_config` est régénéré à chaque démarrage par chaque firmware dans son propre format, et
`moduli` (553 Ko) est réécrit par celui de Dell. Les modes des répertoires `/flash/data0/aim` et `config` se lisent 0777
après le deuxième démarrage, sur le firmware de Dell comme sur le nôtre, alors que le premier démarrage de celui de Dell
montrait 0755 (JFFS2 affiche le mode enregistré à la création après le montage suivant). Rien n'a été trouvé que le
firmware de Dell ne sache pas lire.

## Avant et après

- Exporter les réglages, noter les noms d'utilisateurs et les réglages réseau, vérifier le SHA-256 des deux fichiers.
- Après le retour : se connecter par le web et SSH, vérifier la page de version, les utilisateurs et la page réseau.
- Si la connexion web ne répond pas, essayer `ssh` et `racadm getsysinfo` avant tout redémarrage ; `racadm racreset`
  redémarre l'iDRAC.

## Premier essai sur un vrai iDRAC6 (R710, 2026-12-04)

Image c86b25b5..., installée avec la page de mise à jour de Dell sur un serveur réservé aux tests, « Preserve
Configuration » cochée.

- U-Boot l'accepte et la démarre. Téléversement 3 min 20 s, écriture 4 min ; SSH répond après 116 s, de nouveau 116 s
  après `racreset`.
- Réglages lus par racadm : les mêmes, sauf les valeurs de capacité électrique (490 W avant, 501 W après ; non
  expliqué, elles restent à 501 W après le retour) et `cfgRhostsSyslogEnable`, qui contient un nombre non initialisé
  avec le firmware de Dell aussi.
- OpenSSH 10.6 avec les réglages par défaut d'un client actuel ; connexion web, six langues, aide, recherche, deux
  réglages modifiés et restaurés, 69 pages sur 69, pages de Dell ; capteurs, cycle d'alimentation, réinitialisation
  matérielle, arrêt et marche ; les relevés interrogés par le réseau par un système de supervision extérieur continuent.
- Port 5900 : TLS 1.2 AES256-GCM ; 1079 messages DVC enregistrés, décodés par `relay-dev picture` sans erreur ;
  NumLock envoyé, la LED a répondu. `viewer.jnlp` nécessite `@ST1=` sur ce firmware.
- Voie 2 (bouton Rollback, depuis notre image) : U-Boot démarre le firmware de Dell, SSH après environ 208 s, réglages
  identiques à ceux d'avant l'essai.

Non essayé : la voie 1 sur la vraie machine, 3, 4, 5, le média virtuel, IPMI sur le LAN, RACADM distant, la console
série sur le LAN, SNMP, WS-MAN.
