<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/projects.md)

# Projects (survey of 2026-12-03)

Read from READMEs and repository activity; none tried. Codeberg did not answer.

## Modified Dell firmware
- mdrobniu/idrac6-modern (MIT, 2026-11): TLS, root shell, HTML5 console, repack of 2.92; relay in Python (off the BMC) and C (on it)
- 52sanmao/idrac6-ipv6-patcher (2026-05): 2.92 patched for IPv6
- Stuff By Matt (2017): root on 2.90, http://blog.stuffbymatt.ca/Firmware/dell_idrac6.html
- OpeniDrac: firmimg, idrac-rootfs (32 Dell packages up to 2.92, two for the R510), OpenOCD

## Free firmware
- neuschaefer/wpcm450: reference documentation, mainline Linux work, little since 2024
- OpenBMC #3786: request of 2021, no port found
- StidOfficial/qemu (WPCM450, 2021), zenfish/zbmc (BMC firmware in QEMU; iDRAC6 not checked)
- peterupton/supermicro-X9DRi-F-BMC-update: same SoC, HTML5 console on the BMC, small OABI C proxy

## Consoles without Java
- skylord123/idrac6-rs (Rust, MIT): console, media, sensors, web proxy; protocol docs
- SeineEloquenz/idrac-6-rs (Rust, VNC bridge), tbbuck/ipmicow (Rust, not Dell)
- mhamzahkhan/ipmi-connect, dateo/bmc-console, zheng1/beefkvm, the-curve-consulting/modern-idrac-client (Go)
- DomiStyle/docker-idrac6: most used, but runs Java in a container

## Management
- williamzujkowski/idrac6-manager (Go): power, sensors, logs; no console
