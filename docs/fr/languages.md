<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../languages.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# Langues et aide

L'original a six langues (en fr de es ja zh), choisies par le serveur d'après Accept-Language, et une page d'aide par
page. Ces textes sont ceux de Dell : ils ne sont pas dans ce dépôt de sources (les images du firmware les contiennent, comme celles de Dell).
`langpack/import.py` les fabrique à partir du firmware de l'utilisateur, au moment de la compilation, dans un
répertoire ignoré par git.

    python3 langpack/import.py work/292/rootfs [OUTDIR]      # default work/langpack

- `lang/XX.json.gz` : notre libellé -> texte, seulement les libellés que nous utilisons ; `missing` : les libellés
  pour lesquels le firmware n'a pas de texte. `help/XX.json.gz` : pages nettoyées. `index.json.gz` : langues, page
  d'aide de chacune de nos pages, titres des pages d'aide (pour la recherche). `report.json` : couverture, défauts,
  tailles ; avec `--labels` (sortie de `tools/labels.mjs`), aussi les libellés que la table de correspondance ne
  connaît pas et les deux textes français côte à côte.
- `map.json` : notre libellé -> clé du firmware, ou clés entre accolades. Identifiants seulement. `unmapped` dit
  pourquoi : `own` (texte que seules nos pages ont), `none` (l'original n'a pas ce texte), `symbol`. `keep.fr` : notre
  français reste, parce que l'original est faux, ambigu ou moins clair ; retirer un libellé de cette liste pour obtenir
  l'original. Nouveaux libellés : lancer `tools/labels.mjs`, `tools/suggest.py`, choisir à la main.
- `helpmap.json` : notre page -> pages d'aide, une par étape dans les assistants ; `drop` : les 8 pages du gestionnaire
  de clés, laissées de côté.

En français, le texte du firmware passe en premier (sauf `keep.fr`), puis `webui/site/js/fr.js`.

Ce qui n'a pas de clé (131 libellés, et 6 de la recherche) est à nous : `webui/site/js/own/{de,es,ja,zh}.js`, versionnés,
chargés avec le pack de la langue et après lui. Ils sont écrits par machine et aucun locuteur natif ne les a relus.
Nouveau libellé sans clé : le mettre dans `unmapped`, dans `fr.js` et dans les quatre fichiers (`langpack/test/ui.mjs`
vérifie).

Les chiffres deviennent `#` seulement quand une langue a les mêmes nombres dans le même ordre ; un texte avec un signe
`<...>` cassé est laissé de côté.

## Aide

Le seul choix fait côté serveur dans l'aide d'origine est le nom du produit dans l'en-tête (Enterprise ou Express, Dell
ou OEM) ; les textes sont les mêmes. `product` dans les packs a les deux noms, pour que `ameaPresent` choisisse. Les
scripts de navigation sont lus, pas exécutés ; les « autres options » communes, les styles, les images (décoration
seulement) sont abandonnés. Un fichier JSON par langue, de sorte que rien ne passe par le gestionnaire ESP d'appweb,
qui prend aussi les fichiers `.html` et `.js`.

`webui/site/js/help.js` (`Help`) : panneau latéral, toute la largeur sur un téléphone ; recherche dans toutes les pages
(parties de mots, si bien que le japonais et le chinois n'ont pas besoin de découpage en mots), liste de toutes les
pages, impression, Échap, focus rendu. Les éléments sont copiés un par un depuis un document inerte, jamais par
innerHTML.

## Choix de la langue

`langs.js` (`Langs`) : choix et packs. `langbar.js` : `langBar` et `keepState`. « Automatique (navigateur) » et chaque
langue sous son propre nom, sans drapeaux, dans une seule liste déroulante (`select.langsel`), la même sur la page de
connexion et dans l'en-tête. Par défaut comme l'original : la première langue du navigateur qui est disponible, d'après
sa première partie, si bien que zh-TW obtient le chinois simplifié, le seul. L'anglais et le français n'ont pas besoin
de pack ; une autre langue n'est listée qu'une fois son pack chargé. Tous les packs (55 Ko gzip) sont lus après
l'affichage de la page, si bien qu'un changement n'envoie rien du tout ; l'aide d'une langue est lue quand l'aide est
ouverte. La page est redessinée à partir de la dernière réponse ; `keepState` remet les champs, mots de passe, fichiers,
cases, parties dépliées, défilement, focus, et déplace les éléments `[data-keep]` tels quels. `html lang` : le code,
`zh-Hans` pour le chinois. Polices CJK : celles du système, par `:lang()`.

Les messages (bannière, connexion) sont des fonctions, redites dans la nouvelle langue. La sortie libre produite par le
lecteur (diagnostics, « Read the progress ») a `data-keep` : la boîte est déplacée, ses titres restent dans la langue où
ils ont été produits.

## Où vont les packs

La sortie d'`import.py` (sans `report.json`) à côté du site sous `langpack/`, lisible avant la connexion. `serve.py` y
sert `work/langpack` (`--langpack DIR`). Rien n'en est jamais placé sous `webui/site/`.

Les valeurs venant de l'iDRAC (textes du journal, dates, noms de capteurs) sont en anglais dans toutes les langues, sur
l'original aussi.

## Taille dans le firmware

Aide et packs des six langues : environ 325 Ko gzip (1,6 Mo en clair), alors que les seules pages d'aide d'origine font
4,1 Mo. Conservés en `.gz` seulement : la page les décompresse elle-même (`DecompressionStream` : Chrome 80, Safari
16.4, Firefox 113), le serveur n'a besoin d'aucune modification. Il n'y a pas de `.json` en clair (certains
dépasseraient `LimitResponseBody 200000` d'appweb.conf) : un navigateur sans `DecompressionStream` ne demande aucun pack
et obtient l'anglais (notre propre français s'il demande le français), sans aide.

## Tests

    ROOTFS=work/292/rootfs python3 -m unittest langpack/test/test_import.py   # hostile inputs; no text of the firmware in git
    langpack/test/run.sh NODE_MODULES [SHOTS]                                 # browser, all pages, real packs
