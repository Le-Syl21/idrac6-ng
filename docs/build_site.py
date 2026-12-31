#!/usr/bin/env python3
"""Builds the GitHub Pages site (docs/index.html, docs/fr/index.html, sitemap.xml, robots.txt).

The change table is read from README.md (one table per language), so the site and the README never disagree.
Run it after editing README.md or this file, and commit the output: Pages serves docs/ of main as it is.

    python3 docs/build_site.py
"""
import html
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
SITE = "https://le-syl21.github.io/idrac6-ng/"
REPO = "https://github.com/Le-Syl21/idrac6-ng"
RELEASE = REPO + "/releases/latest"
DISCORD = "https://discord.gg/4CFgD3GWME"
VERIFY = "TqbXre6qrm9jaoj6tFwRRiI2vuQilAZLm6kUJA-etmo"  # Search Console, same account as the owner's other sites
LANGS = {"en": ("English", "", "en_GB"), "fr": ("Français", "fr/", "fr_FR")}

T = {
    "en": {
        "title": "idrac6-ng: modern firmware for the Dell iDRAC6 (PowerEdge 11G)",
        "desc": "A modernised firmware for the Dell iDRAC6 of PowerEdge 11G servers, built on Dell's 2.92: HTML5 console "
                "and web pages instead of Java and ActiveX, OpenSSH 10, updated open-source packages, Active Directory "
                "and single sign-on. Flashed and rolled back with Dell's own update page.",
        "brand": "iDRAC6 <span>NG</span>",
        "nav": [("#proof", "Screenshots"), ("#changes", "What changes"), ("#compat", "Compatibility"), ("#flash", "Flash"), ("#rollback", "Rollback")],
        "lang_label": "Language",
        "h1": "idrac6-ng: a modern firmware for the Dell iDRAC6",
        "lead": "Dell's last iDRAC6 firmware, 2.92, with its Java and ActiveX clients replaced by an HTML5 console and web "
                "pages, and its open-source software brought up to date. Dell's own programs, kernel and boot loader are "
                "kept. Version 2.95 (Build 02), for PowerEdge 11G servers (R310, R410, R510, R610, R710, T310, T410, T610 are the "
                "models Dell lists for 2.92); tried on real R710, R510, R610 and R410 servers and in an emulator.",
        "btn_release": "Download the .d6 image",
        "btn_demo": "Try the demo",
        "btn_docs": "Documentation",
        "btn_discord": "Ask on Discord",
        "h_proof": "Booting from the browser, on a real R710",
        "proof_lead": "Virtual media served by the browser itself: the image files stay on the computer and the page reads "
                      "them as the server asks, through the HTML5 console. No Java, no plug-in. Taken on 2026-12-05 on a "
                      "PowerEdge R710 running this firmware, in Chromium; the text was typed through the console.",
        "proof": [("boot-floppy-drdos.webp", "A floppy image: Caldera DR-DOS 7.03, booted from the virtual floppy drive."),
                  ("boot-usb-ventoy.webp", "A USB key image: Ventoy 1.1.19, booted from virtual USB storage."),
                  ("boot-usb-grub.webp", "The same key: Ventoy's GRUB command line, typed in through the console."),
                  ("boot-cd-tinycore.webp", "A CD image: Tiny Core Linux 16.2 on the server's own Xeon, booted from the virtual CD/DVD drive.")],
        "h_brings": "What it brings",
        "brings": [
            "<strong>No more Java or ActiveX</strong>: the web interface written again in HTML5, with Dell's pages, settings "
            "and six languages, their help and a search of the settings.",
            "<strong>An HTML5 virtual console</strong> in a browser tab, with virtual media (ISO as CD/DVD, disk image as "
            "floppy or USB storage), carried by a small relay on the iDRAC over a TLS WebSocket.",
            "<strong>Updated open-source components</strong>: OpenSSH 10.6p2, OpenSSL 1.0.2u with Debian ELTS patches, "
            "BusyBox 1.36.1, bash 5.3, curl 8.23 and more.",
            "<strong>Active Directory login</strong> through Dell's own PAM module, and <strong>browser single sign-on</strong> "
            "(Kerberos), without Internet Explorer.",
            "<strong>Buttons greyed by privilege</strong>, as Dell's pages do.",
            "<strong>Dell's original interface is still there</strong>, whole: a link at the bottom left of our pages and on the login page leads to it (<code>/login.html</code>).",
        ],
        "h_changes": "What changes, component by component",
        "changes_more": 'Every change, exactly: <a href="{r}/blob/main/docs/dell-changes.md">docs/dell-changes.md</a> and '
                        '<a href="{r}/blob/main/docs/packages.md">docs/packages.md</a>.',
        "th": ("Component", "Dell 2.92", "idrac6-ng 2.95", ""),
        "h_compat": "Compatibility",
        "compat": [
            "Chromium and Firefox on Linux: login (local and Active Directory users), single sign-on, console and virtual "
            "media work. Windows browsers are not tested yet. Safari is not tested by us: a user reports that it works "
            "great from a Mac.",
            "Firefox keeps certificate exceptions per port: accept the iDRAC's certificate once on the relay port too "
            "(<code>https://IDRAC:5901/</code>); the console page links to it.",
            "Single sign-on: open the iDRAC by its name, never its address, and allow the browser to send it its Kerberos ticket.",
            "Thick clients: Dell's Java jars stay in <code>/software/</code> for programs that download them, such as "
            '<a href="https://github.com/DomiStyle/docker-idrac6">DomiStyle/docker-idrac6</a>; port 5900 is unchanged.',
        ],
        "compat_more": 'Full matrix, browser by browser and client by client: <a href="{r}/blob/main/docs/compatibility.md">docs/compatibility.md</a>.',
        "h_flash": "Flashing in three steps",
        "flash": [
            'Download <code>idrac6-ng-VERSION.d6</code> from the <a href="{rel}">latest release</a>. Export your settings and keep '
            "Dell's 2.92 <code>firmimg.d6</code> outside the server.",
            "Open <code>https://IDRAC/login.html</code>, log in, then Remote Access, iDRAC6, Update: choose the <code>.d6</code>, Upload.",
            "Leave “Preserve Configuration” checked, Next, confirm. After a few minutes the iDRAC resets into "
            "idrac6-ng, with its settings, users and SSH keys.",
        ],
        "h_rollback": "Going back: one click",
        "rollback": "The iDRAC keeps two firmwares, and an update writes the standby one: Dell's 2.92 stays there after you "
                    "install idrac6-ng. On the same Dell page, <strong>Rollback</strong>, Next, confirm: the iDRAC switches "
                    "back and resets in seconds (checked on a real R710). After two updates to idrac6-ng in a row, flash "
                    'Dell\'s <code>firmimg.d6</code> with the same page instead. Details: <a href="{r}/blob/main/docs/rollback.md">docs/rollback.md</a>.',
        "h_build": "Build it yourself",
        "build": 'The build starts from your own copy of Dell\'s 2.92 firmware, checks every byte it replaces, and is '
                 'tested in QEMU: <a href="{r}/blob/main/docs/build.md">docs/build.md</a>.',
        "note": "idrac6-ng is not affiliated with, endorsed by or supported by Dell. Flashing is at your own risk: keep Dell's "
                "firmware and your settings at hand.",
        "foot_src": "Source and issues on GitHub",
        "foot_legal": "Dell, iDRAC and PowerEdge are trademarks of Dell Inc. The image contains Dell's firmware with the changes listed here.",
        "readme_heading": "### What changes, component by component",
    },
    "fr": {
        "title": "idrac6-ng : firmware moderne pour l'iDRAC6 de Dell (PowerEdge 11G)",
        "desc": "Un firmware modernisé pour l'iDRAC6 de Dell des serveurs PowerEdge de 11e génération, construit sur le 2.92 "
                "de Dell : console et pages web HTML5 au lieu de Java et d'ActiveX, OpenSSH 10, composants libres à jour, "
                "Active Directory et authentification unique. Flashé et annulé avec la page de mise à jour de Dell.",
        "brand": "iDRAC6 <span>NG</span>",
        "nav": [("#proof", "Captures"), ("#changes", "Ce qui change"), ("#compat", "Compatibilité"), ("#flash", "Flasher"), ("#rollback", "Retour arrière")],
        "lang_label": "Langue",
        "h1": "idrac6-ng : un firmware moderne pour l'iDRAC6 de Dell",
        "lead": "Le dernier firmware iDRAC6 de Dell, le 2.92, dont les clients Java et ActiveX sont remplacés par une console "
                "et des pages web HTML5, et dont les logiciels libres sont mis à jour. Les programmes, le noyau et le "
                "chargeur de démarrage de Dell sont conservés. Version 2.95 (Build 02), pour les serveurs PowerEdge de 11e génération "
                "(R310, R410, R510, R610, R710, T310, T410, T610 sont les modèles que Dell indique pour le 2.92) ; essayé "
                "sur de vrais serveurs R710, R510, R610 et R410 et dans un émulateur.",
        "btn_release": "Télécharger l'image .d6",
        "btn_demo": "Essayer la démo",
        "btn_docs": "Documentation",
        "btn_discord": "Demander sur Discord",
        "h_proof": "Démarrer depuis le navigateur, sur un vrai R710",
        "proof_lead": "Le média virtuel est servi par le navigateur lui-même : les images restent sur l'ordinateur et la "
                      "page les lit à la demande du serveur, par la console HTML5. Ni Java ni module. Captures du 05/12/2026 "
                      "sur un PowerEdge R710 avec ce firmware, dans Chromium ; le texte est tapé par la console.",
        "proof": [("boot-floppy-drdos.webp", "Une image de disquette : Caldera DR-DOS 7.03, démarré depuis le lecteur de disquette virtuel."),
                  ("boot-usb-ventoy.webp", "Une image de clé USB : Ventoy 1.1.19, démarré depuis le stockage USB virtuel."),
                  ("boot-usb-grub.webp", "La même clé : la ligne de commande GRUB de Ventoy, tapée par la console."),
                  ("boot-cd-tinycore.webp", "Une image de CD : Tiny Core Linux 16.2 sur le vrai Xeon du serveur, démarré depuis le lecteur CD/DVD virtuel.")],
        "h_brings": "Ce qu'il apporte",
        "brings": [
            "<strong>Plus de Java ni d'ActiveX</strong> : l'interface web réécrite en HTML5, avec les pages, les réglages et "
            "les six langues de Dell, leur aide et une recherche des réglages.",
            "<strong>Une console virtuelle HTML5</strong> dans un onglet du navigateur, avec médias virtuels (ISO en CD/DVD, "
            "image disque en disquette ou stockage USB), transportée par un petit relais sur l'iDRAC en WebSocket TLS.",
            "<strong>Composants libres à jour</strong> : OpenSSH 10.6p2, OpenSSL 1.0.2u avec les correctifs Debian ELTS, "
            "BusyBox 1.36.1, bash 5.3, curl 8.23, etc.",
            "<strong>Connexion Active Directory</strong> par le module PAM de Dell lui-même, et <strong>authentification "
            "unique dans le navigateur</strong> (Kerberos), sans Internet Explorer.",
            "<strong>Boutons grisés selon les privilèges</strong>, comme le font les pages de Dell.",
            "<strong>L'interface d'origine de Dell est toujours là</strong>, entière : un lien en bas à gauche de nos pages et sur la page de connexion y mène (<code>/login.html</code>).",
        ],
        "h_changes": "Ce qui change, composant par composant",
        "changes_more": 'Chaque modification, exactement : <a href="{r}/blob/main/docs/fr/dell-changes.md">docs/fr/dell-changes.md</a> et '
                        '<a href="{r}/blob/main/docs/fr/packages.md">docs/fr/packages.md</a>.',
        "th": ("Composant", "Dell 2.92", "idrac6-ng 2.95", ""),
        "h_compat": "Compatibilité",
        "compat": [
            "Chromium et Firefox sous Linux : connexion (utilisateurs locaux et Active Directory), authentification unique, "
            "console et médias virtuels fonctionnent. Les navigateurs sous Windows ne sont pas encore testés. Safari n'a "
            "pas été testé par nous : un utilisateur signale que tout fonctionne très bien depuis un Mac.",
            "Firefox garde les exceptions de certificat par port : acceptez aussi une fois le certificat de l'iDRAC sur le "
            "port du relais (<code>https://IDRAC:5901/</code>) ; la page de console y mène.",
            "Authentification unique : ouvrez l'iDRAC par son nom, jamais par son adresse, et autorisez le navigateur à lui "
            "envoyer son ticket Kerberos.",
            "Clients lourds : les jars Java de Dell restent dans <code>/software/</code> pour les programmes qui les "
            'téléchargent, comme <a href="https://github.com/DomiStyle/docker-idrac6">DomiStyle/docker-idrac6</a> ; le port '
            "5900 est inchangé.",
        ],
        "compat_more": 'Matrice complète, navigateur par navigateur et client par client : <a href="{r}/blob/main/docs/fr/compatibility.md">docs/fr/compatibility.md</a>.',
        "h_flash": "Flasher en trois étapes",
        "flash": [
            'Téléchargez <code>idrac6-ng-VERSION.d6</code> depuis la <a href="{rel}">dernière version</a>. Exportez vos réglages et '
            "gardez le <code>firmimg.d6</code> 2.92 de Dell hors du serveur.",
            "Ouvrez <code>https://IDRAC/login.html</code>, connectez-vous, puis Remote Access, iDRAC6, Update : choisissez le "
            "<code>.d6</code>, Upload.",
            "Laissez « Preserve Configuration » coché, Next, confirmez. Après quelques minutes l'iDRAC "
            "redémarre sous idrac6-ng, avec ses réglages, ses utilisateurs et ses clés SSH.",
        ],
        "h_rollback": "Revenir en arrière : un clic",
        "rollback": "L'iDRAC garde deux firmwares, et une mise à jour écrit celui en attente : le 2.92 de Dell y reste après "
                    "l'installation d'idrac6-ng. Sur la même page de Dell, <strong>Rollback</strong>, Next, confirmez : l'iDRAC "
                    "rebascule et redémarre en quelques secondes (vérifié sur un vrai R710). Après deux mises à jour "
                    "d'idrac6-ng de suite, flashez plutôt le <code>firmimg.d6</code> de Dell avec la même page. Détails : "
                    '<a href="{r}/blob/main/docs/fr/rollback.md">docs/fr/rollback.md</a>.',
        "h_build": "Le construire soi-même",
        "build": "La construction part de votre propre copie du firmware 2.92 de Dell, vérifie chaque octet qu'elle remplace, "
                 'et est testée dans QEMU : <a href="{r}/blob/main/docs/fr/build.md">docs/fr/build.md</a>.',
        "note": "idrac6-ng n'est ni affilié à Dell, ni approuvé, ni pris en charge par Dell. Vous flashez à vos risques et "
                "périls : gardez sous la main le firmware de Dell et vos réglages.",
        "foot_src": "Sources et issues sur GitHub",
        "foot_legal": "Dell, iDRAC et PowerEdge sont des marques de Dell Inc. L'image contient le firmware de Dell avec les modifications listées ici.",
        "readme_heading": "### Ce qui change, composant par composant",
    },
}


def inline(md):
    """Markdown cell to HTML: backticks become <code>, the rest is escaped."""
    parts = re.split(r"(`[^`]*`)", md)
    return "".join(f"<code>{html.escape(p[1:-1])}</code>" if p.startswith("`") else html.escape(p) for p in parts)


def readme_table(heading):
    """The first table after `heading` in README.md, as rows of cells."""
    text = (ROOT / "README.md").read_text(encoding="utf-8")
    lines = text[text.index(heading):].splitlines()
    start = next(i for i, l in enumerate(lines) if l.startswith("|"))
    end = next(i for i in range(start, len(lines)) if not lines[i].startswith("|"))
    return [[c.strip() for c in l.strip().strip("|").split("|")] for l in lines[start + 2:end]]


def page(lang):
    t = T[lang]
    name, prefix, locale = LANGS[lang]
    up = "../" if prefix else ""
    url = SITE + prefix
    fmt = {"r": REPO, "rel": RELEASE}
    alt = "\n".join(f'<link rel="alternate" hreflang="{k}" href="{SITE + v[1]}">' for k, v in LANGS.items())
    alt += f'\n<link rel="alternate" hreflang="x-default" href="{SITE}">'
    ld = ('{"@context": "https://schema.org", "@type": "SoftwareApplication", "name": "idrac6-ng", '
          '"applicationCategory": "Firmware", "operatingSystem": "Dell iDRAC6", "softwareVersion": "2.95.02", '
          f'"url": "{url}", "downloadUrl": "{RELEASE}", "inLanguage": "{lang}", '
          f'"description": "{t["desc"].replace(chr(34), chr(39))}"}}')
    langs = "".join(
        f'<li><a href="{up}{v[1]}" hreflang="{k}" lang="{k}"{" aria-current=" + chr(34) + "true" + chr(34) if k == lang else ""}>{v[0]}</a></li>'
        for k, v in LANGS.items())
    globe = ('<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" '
             'stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 '
             '9M12 3c-2.5 2.7-3.8 5.7-3.8 9s1.3 6.3 3.8 9"/></svg>')
    nav = "".join(f'<a href="{h}">{html.escape(x)}</a>' for h, x in t["nav"])
    rows = readme_table(t["readme_heading"])
    legend = (ROOT / "README.md").read_text(encoding="utf-8")
    legend = legend[legend.index(t["readme_heading"]):].splitlines()[2]
    legend = html.escape(legend.split(" Full details")[0].split(" Tous les détails")[0])
    trs = "\n".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r[:3]) + f'<td class="mark">{r[3]}</td></tr>' for r in rows)
    ths = "".join(f"<th>{html.escape(h)}</th>" for h in t["th"])
    docs = f"{REPO}/tree/main/docs" + ("/fr" if lang == "fr" else "")
    figs = "\n".join(f'<figure><a href="{up}img/{f}"><img src="{up}img/{f}" alt="{html.escape(c)}" width="1600" height="1000" loading="lazy"></a>'
                      f'<figcaption>{html.escape(c)}</figcaption></figure>' for f, c in t["proof"])
    li = lambda xs: "\n".join(f"<li>{x.format(**fmt)}</li>" for x in xs)
    return f"""<!doctype html>
<html lang="{lang}" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(t["title"])}</title>
<meta name="description" content="{html.escape(t["desc"])}">
<meta name="google-site-verification" content="{VERIFY}">
<link rel="canonical" href="{url}">
{alt}
<meta property="og:type" content="website">
<meta property="og:title" content="{html.escape(t["title"])}">
<meta property="og:description" content="{html.escape(t["desc"])}">
<meta property="og:url" content="{url}">
<meta property="og:locale" content="{locale}">
<meta name="twitter:card" content="summary">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🖥️</text></svg>">
<link rel="stylesheet" href="{up}style.css?v=2">
<script type="application/ld+json">{ld}</script>
</head>
<body>
<header class="site"><div class="wrap">
<a class="brand" href="./">{t["brand"]}</a>
<nav class="main">{nav}</nav>
<details class="lang"><summary aria-label="{t["lang_label"]}">{globe}<span>{name}</span></summary><ul>{langs}</ul></details>
</div></header>
<main><div class="wrap">
<h1>{html.escape(t["h1"])}</h1>
<p class="lead">{html.escape(t["lead"])}</p>
<p><a class="btn" href="{RELEASE}">{t["btn_release"]}</a> <a class="btn ghost" href="{up}demo/">{t["btn_demo"]}</a> <a class="btn ghost" href="{docs}">{t["btn_docs"]}</a> <a class="btn ghost" href="{DISCORD}">{t["btn_discord"]}</a></p>

<h2>{t["h_brings"]}</h2>
<ul>
{li(t["brings"])}
</ul>

<h2 id="proof">{t["h_proof"]}</h2>
<p>{html.escape(t["proof_lead"])}</p>
<div class="shots">
{figs}
</div>

<h2 id="changes">{t["h_changes"]}</h2>
<p class="legend">{legend}</p>
<div class="table"><table class="changes">
<thead><tr>{ths}</tr></thead>
<tbody>
{trs}
</tbody></table></div>
<p>{t["changes_more"].format(**fmt)}</p>

<h2 id="compat">{t["h_compat"]}</h2>
<ul>
{li(t["compat"])}
</ul>
<p>{t["compat_more"].format(**fmt)}</p>

<h2 id="flash">{t["h_flash"]}</h2>
<ol>
{li(t["flash"])}
</ol>

<h2 id="rollback">{t["h_rollback"]}</h2>
<p>{t["rollback"].format(**fmt)}</p>

<h2>{t["h_build"]}</h2>
<p>{t["build"].format(**fmt)}</p>

<p class="note">{html.escape(t["note"])}</p>
</div></main>
<footer class="site"><div class="wrap">
<a href="{REPO}">{t["foot_src"]}</a>
<a href="{DISCORD}">Discord</a>
<span>{html.escape(t["foot_legal"])}</span>
</div></footer>
</body>
</html>
"""


def main():
    for lang, (_, prefix, _) in LANGS.items():
        out = DOCS / prefix / "index.html"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(page(lang), encoding="utf-8")
    links = "".join(f'<xhtml:link rel="alternate" hreflang="{k}" href="{SITE + v[1]}"/>' for k, v in LANGS.items())
    urls = "\n".join(f"<url><loc>{SITE + v[1]}</loc>{links}</url>" for v in LANGS.values())
    (DOCS / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
                                      f'xmlns:xhtml="http://www.w3.org/1999/xhtml">\n{urls}\n</urlset>\n', encoding="utf-8")
    (DOCS / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {SITE}sitemap.xml\n", encoding="utf-8")


if __name__ == "__main__":
    main()
