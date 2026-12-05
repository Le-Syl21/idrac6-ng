<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/java-console.md)

# The Java console in 2.92

In `usr/local/www/software/` of the rootfs (listed on 2026-12-03, not decompiled nor run).

- `avctKVM.jar` (1 MB): the client. 504 classes, Java 6 bytecode (50), mostly obfuscated names.
  Main class `com.avocent.idrac.kvm.Main`. Packages: `com/avocent/{idrac,kvm,vm,protocols,lib,a}`.
  Signed by Dell and Avocent, SHA-1 digests.
- `avctKVMIO*.jar`: no class, one native library each (Linux 32/64, Windows 32/64, Mac 64),
  `libavctKVMIO.so`, `avctKVMIO.dll`.
- `avctVM*.jar`: native library of the virtual media, same systems.
- `jpcsc.jar`, `avctJPCSC*.jar`: smart card.
- `AVCT_KVM_VM.cab`: ActiveX viewer (`videoviewer.ocx`, 2012), with its own OpenSSL DLLs.
  `rac5scl.cab`, `scadplugin.cab`: smart card login.
- `viewer.esp` is an old sample JNLP (root/password, port 2068). The real `viewer.jnlp` is built by
  `guiDataServer` (class `JNLPDataAgent`): strings hold its template, `kmport`/`vport`, a privilege
  mask, boot capture replay and a virtual media start.
