<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../qemu.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# L'iDRAC6 dans QEMU

Le noyau et le système de fichiers racine de la 2.92 de Dell, non modifiés, sur un WPCM450 émulé (`idrac6-bmc`,
fork de QEMU 6.1 plus `qemu/wpcm450.patch`). Ses sshd, appweb, guiDataServer et avct_server tournent.

## Lancer

Il faut `work/292/img` (kernel.img, rootfs.img, uboot.img), l'image `idrac6-qemu`
(`docker build -t idrac6-qemu qemu`) et le binaire :

    docker run --rm -v $PWD/vendor/qemu-wpcm450:/src:ro -v $PWD/work/qbuild:/build \
      -v $PWD/qemu:/q:ro idrac6-qemu /q/build.sh

- `qemu/start.sh` : démarre le conteneur `idrac6-emu`. État dans `work/state` (nor.img, sd.img, console.log) ;
  supprimer les deux images pour revenir aux réglages d'usine.
- `qemu/check.sh` : bannière SSH, page HTTPS, connexion web, données web, `racadm` par SSH.
- Dans le conteneur seulement, aucun port n'est publié : 8443 (HTTPS), 8022 (SSH), 8080 (HTTP), 8900 (console, 5900
  dans l'invité). Identifiants d'usine root/calvin. Adresse de l'invité 192.168.0.120.
- HTTPS répond en 3 minutes environ. SSH prend un peu plus de 3 minutes au premier démarrage (il crée ses clés
  d'hôte), moins de 2 ensuite.
- Console série : `docker exec -it idrac6-emu socat -,raw,echo=0 unix:/tmp/serial`, shell root une fois le démarrage
  terminé. Moniteur : `/tmp/mon`.
- Un shell pendant le démarrage : `APPEND=init=/bin/sh qemu/start.sh`, puis sur la console
  `sh -i </dev/console >/dev/console 2>&1 & exec /sbin/init`.
- Les clients actuels ont besoin de `--ciphers DEFAULT:@SECLEVEL=0` (curl) : Dell propose une petite clé DH.

## Ce qui bloquait le démarrage (2026-12-03)

1. `postinit_adv.sh` restait bloqué dans `S_3157_UsbDrivers_.sh` : `insmod g_ci13410-hs.ko` en état D, dans
   `bus_for_each_dev`. Les contrôleurs de périphérique USB se lisaient à zéro, donc `DCCPARAMS` donnait 0 point de
   terminaison ; `ci13410_probe` ne configurait alors aucun point de terminaison, pas même le 0, et `composite_bind`
   appelait à travers ses `ops` NULL (oops). L'insmod mourant gardait le bus verrouillé pour le suivant. Corrigé par
   `hw/misc/wpcm450_usbd.c`.
2. appweb cessait de répondre quelque temps plus tard : un `nanosleep` de 2 ms expirant à 3355 s de temps de
   fonctionnement, lu dans `/proc/timer_list` à 604 s ; de même pour AppMonitor, pm et d'autres. Le modèle de
   minuterie de QEMU renvoyait un `TDR` énorme lorsqu'il était lu entre l'expiration d'une minuterie et son traitement
   par QEMU, et le `wpcm450_gettimeoffset` de Dell le transforme en un saut de l'horloge (près d'une heure). Corrigé
   dans `npcm7xx_timer.c`.

L'entropie, l'I2C, PECI et le chien de garde n'étaient pas en cause.

## Émulé

ARM926, 2 UART, minuteries et chien de garde, AIC, GPIO avec événements, NOR SPI à travers le FIU (un fichier), carte
SD (SDHCI par l'événement GPIO 7), 2 EMC (l'eth0 de Dell est le second, 0xb0003000, AIC 17 et 18, PHY sur son MII),
CPLD (en partie), GCR, horloges, contrôleur mémoire, PWM.

## Simulé

- Contrôleurs de périphérique USB (0xb0005000, 0xb0006000) : registres seulement ; aucun hôte n'est branché et
  aucune interruption n'est levée. Les 8 points de terminaison sont notre choix. Le média virtuel et le clavier
  n'atteignent donc rien.
- Tout le reste se lit à zéro : I2C/SMBus, PECI, ADC, KCS, capture vidéo, tachymètres, SSPI, AES. Donc pas de
  capteurs, pas de FRU, pas de numéro de service, hôte vu éteint, pas de vidéo à afficher dans la console.
- La carte SD a des partitions scratchpad et OEM vides : les messages « loop2 too big », « unable to read boot
  sector » et `/mmc1` en lecture seule concernent les images Maser (Lifecycle) absentes.
- L'horloge démarre en 1970. L'adresse MAC est celle sur laquelle Dell se rabat.
- La boucle d'inactivité occupe un cœur de l'hôte.
- `racadm getsysinfo` n'affiche pas d'adresse réseau, contrairement aux données web : pas étudié.
