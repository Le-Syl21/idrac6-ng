<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../projects.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Projets (état des lieux du 2026-12-03)

Lu dans les README et l'activité des dépôts ; aucun essayé. Codeberg n'a pas répondu.

## Firmware Dell modifié
- mdrobniu/idrac6-modern (MIT, 2026-11) : TLS, shell root, console HTML5, réempaquetage de la 2.92 ; relais en Python (hors du BMC) et en C (dessus)
- 52sanmao/idrac6-ipv6-patcher (2026-05) : 2.92 corrigée pour IPv6
- Stuff By Matt (2017) : root sur la 2.90, http://blog.stuffbymatt.ca/Firmware/dell_idrac6.html
- OpeniDrac : firmimg, idrac-rootfs (32 paquets Dell jusqu'à la 2.92, deux pour le R510), OpenOCD

## Firmware libre
- neuschaefer/wpcm450 : documentation de référence, travail pour Linux principal, peu de chose depuis 2024
- OpenBMC #3786 : demande de 2021, aucun portage trouvé
- StidOfficial/qemu (WPCM450, 2021), zenfish/zbmc (firmware BMC dans QEMU ; iDRAC6 non vérifié)
- peterupton/supermicro-X9DRi-F-BMC-update : même SoC, console HTML5 sur le BMC, petit proxy C OABI

## Consoles sans Java
- skylord123/idrac6-rs (Rust, MIT) : console, média, capteurs, proxy web ; documentation du protocole
- SeineEloquenz/idrac-6-rs (Rust, pont VNC), tbbuck/ipmicow (Rust, pas Dell)
- mhamzahkhan/ipmi-connect, dateo/bmc-console, zheng1/beefkvm, the-curve-consulting/modern-idrac-client (Go)
- DomiStyle/docker-idrac6 : le plus utilisé, mais fait tourner Java dans un conteneur

## Gestion
- williamzujkowski/idrac6-manager (Go) : alimentation, capteurs, journaux ; pas de console
