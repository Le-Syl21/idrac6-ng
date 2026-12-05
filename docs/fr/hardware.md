<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../hardware.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Matériel et démarrage

Sources : wiki neuschaefer/wpcm450, documentation d'idrac6-modern, source d'U-Boot 1.70. Non vérifié sur nos machines.

- SoC WPCM450 : ARM926EJ-S (ARMv5TEJ, pas de VFP). Un R610 montre 112 Mio de RAM à Linux.
- Firmware de Dell : Linux 2.6.23.1, ancienne ABI ARM (OABI) seulement. Le code EABI (Rust, Go, C actuel) reçoit
  SIGILL, selon idrac6-modern.
- `firmimg.d6` : en-tête de 512 octets, puis noyau (uImage), rootfs (cramfs/squashfs), U-Boot. CRC32 seulement ;
  aucune signature trouvée (en-tête d'OpeniDrac, idrac6-modern sur la 2.92).
- Deux banques de firmware et un menu série `RECOVER>` (affirmation d'idrac6-modern).
- `J_IBMC_MFG` déverrouille l'invite d'U-Boot, `J_IBMC_RST` réinitialise le BMC, JTAG ARM 20 broches (`BMC_JTAG`) :
  vus sur T110/R610. **R510 : à vérifier.**
- Programmes fermés : `fullfw` (gestion du matériel, IPMI ; probablement les ventilateurs), `avct_server` (console).

| Fonction | Linux principal | Dell 2.6.23 |
|---|---|---|
| CPU, minuterie, UART, chien de garde, GPIO, flash SPI | oui | oui |
| Ethernet, NC-SI | non (correctifs) | binaire |
| I2C, PWM/ventilateurs, PECI, ADC, gadget USB, SD/eMMC, KCS | non | source |
| Capture vidéo (GFXI/VCD) | non | binaire seulement |
