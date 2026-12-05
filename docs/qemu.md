<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/qemu.md)

# The iDRAC6 in QEMU

Dell's 2.92 kernel and root filesystem, unmodified, on an emulated WPCM450 (`idrac6-bmc`, QEMU 6.1
fork plus `qemu/wpcm450.patch`). Its sshd, appweb, guiDataServer and avct_server run.

## Run

Needs `work/292/img` (kernel.img, rootfs.img, uboot.img), the image `idrac6-qemu`
(`docker build -t idrac6-qemu qemu`) and the binary:

    docker run --rm -v $PWD/vendor/qemu-wpcm450:/src:ro -v $PWD/work/qbuild:/build \
      -v $PWD/qemu:/q:ro idrac6-qemu /q/build.sh

- `qemu/start.sh`: starts the container `idrac6-emu`. State in `work/state` (nor.img, sd.img,
  console.log); delete the two images for factory settings.
- `qemu/check.sh`: SSH banner, HTTPS page, web login, web data, `racadm` over SSH.
- Inside the container only, no port is published: 8443 (HTTPS), 8022 (SSH), 8080 (HTTP), 8900
  (console, 5900 in the guest). Factory login root/calvin. Guest address 192.168.0.120.
- HTTPS answers within about 3 minutes. SSH takes a little over 3 on the first boot (it makes its host
  keys), less than 2 afterwards.
- Serial console: `docker exec -it idrac6-emu socat -,raw,echo=0 unix:/tmp/serial`, root shell
  once the boot is over. Monitor: `/tmp/mon`.
- A shell during the boot: `APPEND=init=/bin/sh qemu/start.sh`, then on the console
  `sh -i </dev/console >/dev/console 2>&1 & exec /sbin/init`.
- Current clients need `--ciphers DEFAULT:@SECLEVEL=0` (curl): Dell offers a small DH key.

## What blocked the boot (2026-12-03)

1. `postinit_adv.sh` hung in `S_3157_UsbDrivers_.sh`: `insmod g_ci13410-hs.ko` in state D, in
   `bus_for_each_dev`. The USB device controllers read as zero, so `DCCPARAMS` gave 0 endpoints;
   `ci13410_probe` then set up no endpoint at all, not even endpoint 0, and `composite_bind` called
   through its NULL `ops` (oops). The dying insmod kept the bus locked for the next one. Fixed by
   `hw/misc/wpcm450_usbd.c`.
2. appweb stopped answering some time later: a 2 ms `nanosleep` expiring at 3355 s of uptime,
   read in `/proc/timer_list` at 604 s; AppMonitor, pm and others likewise. QEMU's timer model
   returned a huge `TDR` when read between a timer's expiry and QEMU handling it, and Dell's
   `wpcm450_gettimeoffset` turns this into a jump of the clock (nearly an hour). Fixed in
   `npcm7xx_timer.c`.

Entropy, I2C, PECI and the watchdog were not in cause.

## Emulated

ARM926, 2 UARTs, timers and watchdog, AIC, GPIO with events, SPI NOR through the FIU (a file),
SD card (SDHCI through GPIO event 7), 2 EMC (Dell's eth0 is the second, 0xb0003000, AIC 17 and 18,
PHY on its MII), CPLD (partly), GCR, clocks, memory controller, PWM.

## Faked

- USB device controllers (0xb0005000, 0xb0006000): registers only; no host is plugged in and no
  interrupt is raised. The 8 endpoints are our choice. Virtual media and keyboard therefore reach
  nothing.
- The whole rest reads as zero: I2C/SMBus, PECI, ADC, KCS, video capture, tachometers, SSPI, AES.
  So no sensors, no FRU, no service tag, host seen powered off, no video to show in the console.
- The SD card has empty scratchpad and OEM partitions: "loop2 too big", "unable to read boot
  sector" and read-only `/mmc1` messages are about the missing Maser (Lifecycle) images.
- The clock starts in 1970. The MAC address is whatever Dell falls back to.
- The idle loop keeps one host core busy.
- `racadm getsysinfo` shows no network address, unlike the web data: not looked into.
