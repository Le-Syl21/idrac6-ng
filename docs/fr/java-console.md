<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../java-console.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# La console Java de la 2.92

Dans `usr/local/www/software/` du rootfs (listé le 2026-12-03, ni décompilé ni exécuté).

- `avctKVM.jar` (1 Mo) : le client. 504 classes, bytecode Java 6 (50), noms surtout obscurcis.
  Classe principale `com.avocent.idrac.kvm.Main`. Paquetages : `com/avocent/{idrac,kvm,vm,protocols,lib,a}`.
  Signé par Dell et Avocent, empreintes SHA-1.
- `avctKVMIO*.jar` : aucune classe, une bibliothèque native chacun (Linux 32/64, Windows 32/64, Mac 64),
  `libavctKVMIO.so`, `avctKVMIO.dll`.
- `avctVM*.jar` : bibliothèque native du média virtuel, mêmes systèmes.
- `jpcsc.jar`, `avctJPCSC*.jar` : carte à puce.
- `AVCT_KVM_VM.cab` : visionneuse ActiveX (`videoviewer.ocx`, 2012), avec ses propres DLL OpenSSL.
  `rac5scl.cab`, `scadplugin.cab` : connexion par carte à puce.
- `viewer.esp` est un ancien exemple de JNLP (root/password, port 2068). Le vrai `viewer.jnlp` est construit par
  `guiDataServer` (classe `JNLPDataAgent`) : ses chaînes contiennent son modèle, `kmport`/`vport`, un masque de
  privilèges, la relecture de la capture de démarrage et un lancement du média virtuel.
