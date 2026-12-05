<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/hardware.md)

# Hardware and boot

Sources: neuschaefer/wpcm450 wiki, idrac6-modern docs, U-Boot 1.70 source. Not checked on our machines.

- SoC WPCM450: ARM926EJ-S (ARMv5TEJ, no VFP). An R610 shows 112 MiB of RAM to Linux.
- Dell firmware: Linux 2.6.23.1, old ARM ABI (OABI) only. EABI code (Rust, Go, current C) gets
  SIGILL, according to idrac6-modern.
- `firmimg.d6`: 512-byte header, then kernel (uImage), rootfs (cramfs/squashfs), U-Boot.
  CRC32 only; no signature found (OpeniDrac header, idrac6-modern on 2.92).
- Two firmware banks and a serial `RECOVER>` menu (idrac6-modern's claim).
- `J_IBMC_MFG` unlocks the U-Boot prompt, `J_IBMC_RST` resets the BMC, 20-pin ARM JTAG
  (`BMC_JTAG`): seen on T110/R610. **R510: to check.**
- Closed programs: `fullfw` (hardware management, IPMI; presumably fans), `avct_server` (console).

| Function | Mainline Linux | Dell 2.6.23 |
|---|---|---|
| CPU, timer, UART, watchdog, GPIO, SPI flash | yes | yes |
| Ethernet, NC-SI | no (patches) | binary |
| I2C, PWM/fans, PECI, ADC, USB gadget, SD/eMMC, KCS | no | source |
| Video capture (GFXI/VCD) | no | binary only |
