<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/languages.md)

# Languages and help

The original has six languages (en fr de es ja zh), chosen by the server from Accept-Language, and one help page per
page. Those texts are Dell's: they are not in this source repository (the firmware images carry them, as Dell's do). `langpack/import.py` makes
them from the firmware of the user, at build time, into a directory ignored by git.

    python3 langpack/import.py work/292/rootfs [OUTDIR]      # default work/langpack

- `lang/XX.json.gz`: our label -> text, only the labels we use; `missing`: labels that the firmware has no text for.
  `help/XX.json.gz`: cleaned pages. `index.json.gz`: languages, help page of each of our pages, titles of the help pages (for
  the search). `report.json`: coverage, defects, sizes; with `--labels` (output of
  `tools/labels.mjs`) also the labels that the map does not know and both French texts side by side.
- `map.json`: our label -> key of the firmware, or keys in braces. Identifiers only. `unmapped` says why: `own` (text
  that only our pages have), `none` (the original has no such text), `symbol`. `keep.fr`: our French stays, because the
  original is wrong, ambiguous or less clear; remove a label from it to get the original. New labels: run
  `tools/labels.mjs`, `tools/suggest.py`, choose by hand.
- `helpmap.json`: our page -> help pages, one per step in the wizards; `drop`: the 8 pages of the key manager, left out.

In French the text of the firmware comes first (but `keep.fr`), then `webui/site/js/fr.js`.

What has no key (131 labels, and 6 of the search) is ours: `webui/site/js/own/{de,es,ja,zh}.js`, committed, loaded with the pack of the
language and after it. They are machine-written and no native speaker has read them. New label without a key: put it in
`unmapped`, in `fr.js` and in the four files (`langpack/test/ui.mjs` checks).

Digits become `#` only when a language has the
same numbers in the same order; a text with a broken `<...>` sign is left out.

## Help

The only server-side choice in the original help is the product name in the header (Enterprise or Express, Dell or OEM);
the texts are the same. `product` in the packs has both names, for `ameaPresent` to choose. Navigation scripts are read,
not run; common "other options", styles, images (decoration only) are dropped. One JSON file per language, so nothing
goes through the ESP handler of appweb, which also takes `.html` and `.js` files.

`webui/site/js/help.js` (`Help`): side panel, whole width on a phone; search over all pages (parts of words, so Japanese and
Chinese need no word division), list of all pages, print, Escape, focus given back. Elements are copied one by one from an inert
document, never by innerHTML.

## Language choice

`langs.js` (`Langs`): choice and packs. `langbar.js`: `langBar` and `keepState`. "Automatic (browser)" and each language under
its own name, no flags, in one drop-down list (`select.langsel`), the same on the login page and in the header. Default as the original: first language of the
browser that is there, by its first part, so zh-TW gets the simplified Chinese, the only one. English and French need no pack;
another language is listed only once its pack is loaded. All packs (55 KB gzip) are read after the page is there, so a switch
sends nothing at all; the help of a language is read when the help is open. The page is drawn again from the last answer;
`keepState` puts back fields, passwords, files, checks, unfolded parts, scroll, focus, and moves `[data-keep]` elements as they are.
`html lang`: the code, `zh-Hans` for Chinese. CJK fonts: those of the system, by `:lang()`.

Messages (banner, login) are functions, said again in the new language. Free output made by the reader (diagnostics, "Read
the progress") has `data-keep`: the box is moved, its headings stay in the language where they were made.

## Where the packs go

The output of `import.py` (without `report.json`) beside the site as `langpack/`, readable before the login. `serve.py` serves
`work/langpack` there (`--langpack DIR`). Nothing of it is ever put under `webui/site/`.

Values from the iDRAC (log texts, dates, sensor names) are English in every language, on the original too.

## Size in the firmware

Help and packs of the six languages: about 325 KB gzip (1.6 MB plain), where the original help pages alone are 4.1 MB.
Kept as `.gz` only: the page unpacks them itself (`DecompressionStream`: Chrome 80, Safari 16.4, Firefox 113), the server
needs no change. There is no plain `.json` (some would be above `LimitResponseBody 200000` of appweb.conf): a browser
without `DecompressionStream` asks for no pack and gets English (our own French if it asks for French), without help.

## Tests

    ROOTFS=work/292/rootfs python3 -m unittest langpack/test/test_import.py   # hostile inputs; no text of the firmware in git
    langpack/test/run.sh NODE_MODULES [SHOTS]                                 # browser, all pages, real packs
