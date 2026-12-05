<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../firmware-2.92.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Firmware 2.92 (A00), vérifié par nous le 2026-12-03

`ESM_Firmware_KPCCC_LN32_2.92_A00.BIN`, SHA-256
`c2fbde2908677ff77c8095e263320941d9f6b6d9fc0df26b5f75ae9ed293dcb6` (comme sur la page de Dell).
Dépaqueté par `tools/extract.py`, qui n'en exécute rien.

| Partie de `firmimg.d6` | Décalage | Taille | CRC32 |
|---|---|---|---|
| en-tête (v1, 3 images, 2.92 build 5, `WHOV`) | 0 | 512 | OK |
| noyau (uImage, 2019-01-16) | 0x200 | 4479968 | OK |
| rootfs (cramfs) | 0x445e00 | 52207616 | OK |
| U-Boot 1.2.0, Avocent 1.13.8, Whoville | 0x360fe00 | 142904 | OK |

- Chaque fichier ordinaire et chaque lien de `vendor/idrac-rootfs` (hormis son `.gitkeep`) est identique aux nôtres.
- Les chaînes propres à U-Boot : vérifications de **CRC** de l'en-tête, du noyau, du rootfs et d'U-Boot, un menu
  « Firmware Recovery Option » et une invite `RECOVER>` ; rien sur une signature. Chaînes seulement, pas désassemblé,
  et le chemin de mise à jour dans le firmware en fonctionnement n'est pas encore étudié.
- La page de Dell liste R310, R410, R510, R610, R710, T310, T410 et T610.
- OpenSSL 1.0.2h, OpenSSH 7.4, BusyBox 1.8.2, GCC 3.4.5. `kverify` est l'outil Kerberos de Heimdal, pas une
  vérification du firmware.

## Serveur web (lu, pas exécuté)

- `S_7600_appweb.sh` remplit `usr/local/etc/appweb/appweb.conf.template` (texte brut : `Listen`, chiffrements,
  gestionnaires) à chaque démarrage, à partir du magasin de réglages (`aim_config_get_*`).
- `S_7602_appweb_monitor.sh` tue appweb après des vérifications répétées montrant plus de 8 sockets en CLOSE_WAIT : un
  proxy doit fermer proprement ses connexions.
- Gestionnaires : `/data`, `/csvdata`, `/bindata`, `/textdata` (guiDataServer), `/wsman`, `/fwupload`,
  `/viewer.jnlp`, captures sous `/tmp`.

## Serveur SSH (lu, pas exécuté)

- OpenSSH 7.4, `UsePrivilegeSeparation no`, clé d'hôte DSA encore créée, MAC `hmac-sha1,umac-64,hmac-ripemd160`,
  chiffrements AES-CTR seulement. `KexAlgorithms` non réglé.
- PAM : comptes LDAP ou locaux par les modules de Dell, `maxsessions=2`. Clés publiques autorisées quand la carte
  Enterprise est présente (`ameastatus_bool_amea_present`).
- La configuration est copiée depuis l'image à chaque démarrage, puis modifiée par `sshd.startup` (port, délai).
- `iptables` et la table filter existent ; aucun module NAT trouvé.
