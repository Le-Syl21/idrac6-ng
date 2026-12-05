<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../plan.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Plan

## Décision (le propriétaire, 2026-12-03)

Moderniser le firmware 2.92 de Dell : le comprendre, abandonner la console Java au profit du HTML5 standard, mettre à
jour ce qui peut l'être. **Le noyau de Dell (2.6.23.1) et ses pilotes peuvent rester tant que SSH et HTTPS sont
sécurisés.**

## Mesuré sur notre extraction

- libc 2.3.6, OpenSSL 1.0.2h (`libssl.so.1.0.0`), OpenSSH 7.4, BusyBox 1.8.2.
- `sshd` est lié aux bibliothèques propres à Dell (`libaim`, `libosi`, `libosAbs32`) : pas un OpenSSH d'origine.
- Une soixantaine de programmes et bibliothèques sont liés à libssl/libcrypto 1.0.0, y compris des fermés
  (`fullfw`, `avct_server`, `appweb`) : la bibliothèque ne peut être remplacée que par une autre 1.0.2.
- Busybox, openssl et sshd démarrent sous `qemu-arm` avec le rootfs extrait comme préfixe.
- `usr/local/www/software` (Java, ActiveX) fait environ 7,5 Mo. Partition rootfs : 56 Mo dans la source d'U-Boot
  1.70, image de 52,2 Mo. 112 Mio de RAM vus sur un R610.
- Les 24 modules de `lib/modules/` ont chacun une entrée de Makefile dans la source 2.92 de Dell ; sa configuration a
  `CONFIG_AEABI` désactivé (OABI seulement). Non compilés.

## Conception : des proxys en façade (le propriétaire, 2026-12-03)

Les serveurs de Dell restent, liés à 127.0.0.1 ; les nôtres, avec un OpenSSL actuel statique, font face au réseau.

- HTTPS : façade TLS sur 443, proxy inverse vers appweb.
- SSH : notre serveur prend la connexion, ouvre une session sur l'ancien sshd, relaie le terminal.
- Console : page HTML5 et WebSocket sur la façade HTTPS, protocole Avocent vers 127.0.0.1:5900.
- BusyBox : essayé plus tard, conservé seulement s'il fonctionne.

À vérifier : si Dell compte les échecs de connexion par adresse (tout le monde serait 127.0.0.1) ; si appweb lie une
session à une adresse ; les redirections et le JNLP qui utilisent l'adresse du serveur ; la mémoire ; le temps de
négociation sur l'ARM926 (préférer ECDSA P-256, X25519, ChaCha20).

## Chaîne de compilation (fonctionne sous QEMU, 2026-12-03)

Le portage `arm` de Debian lenny (OABI, GCC 4.3.2, glibc 2.7), son compilateur exécuté par qemu-user dans un
conteneur : `toolchain/`. Un programme statique compilé avec elle a des appels système `swi 0x9000xx` et tourne sous
`qemu-arm -cpu arm926`. Les flottants utilisent des instructions FPA ; la configuration de Dell a `CONFIG_FPE_NWFPE`,
qui les émule. QEMU est plus permissif que la puce, selon idrac6-modern : le vrai matériel tranche.

## Étapes

1. [x] Chaîne de compilation OABI qui produit un programme tournant sous QEMU
2. [ ] Proxy SSH
3. [ ] Proxy inverse HTTPS
4. [ ] Console HTML5 servie par cette façade ; puis retirer Java et ActiveX
5. [ ] OpenSSL 1.0.2h vers 1.0.2u pour ce qui y est encore lié ; BusyBox
6. [ ] Garder chaque autre service de l'original (Telnet, SNMP, WS-Man, RACADM distant, IPMI sur le LAN, port 5900) avec son réglage ; Telnet désactivé par défaut. Rien n'est supprimé.
7. [ ] Reconstruire l'image, vérifier les CRC et la taille ; seulement ensuite discuter d'une machine de rechange

## Prouvé sous QEMU (2026-12-03)

OpenSSL 3.5.10 (LTS) statique se compile avec la chaîne OABI, sans erreur, en 5 minutes
(`toolchain/build_openssl.sh`). `spike/tls13.c`, lié à lui, fait 3,0 Mo sans symboles et sert TLS 1.3 (AES-GCM,
ChaCha20) et TLS 1.2 ECDHE-ECDSA à un curl actuel, refuse TLS 1.1, et a répondu à 44 requêtes d'affilée sur
`qemu-arm -cpu arm926`. Non mesuré : la vitesse et la mémoire sur la puce, l'aléa au démarrage sur 2.6.23 (pas de
getrandom : /dev/urandom), le noyau de Dell lui-même.
