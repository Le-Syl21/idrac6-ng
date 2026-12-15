#!/usr/bin/env python3
"""build_demo.py [OUT]: the static demo of the web pages and the virtual console (default OUT: docs/demo).

The pages of webui/site and the console of console/web, copied as they are, with the demo's backend in place of the
iDRAC: api.js calls demoFetch() (webui/demo/backend.js, answers from webui/fixtures/demo.json in the browser) instead of
fetch(); the console gets the demo's server (webui/demo/console-server.js) through its `socket` option, and the demo's
decoder-worker.js draws that server's text screen. A banner says what this is. Nothing is asked of any other host: the page
carries a policy that only lets it reach its own files. The firmware build never sees webui/demo.

Rerun after a change of the pages, the console or webui/demo, and commit OUT: GitHub Pages serves docs/ as it is.
A text that the build replaces and cannot find stops it: look at the change of the pages then."""
import gzip, json, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
SITE, CONSOLE, DEMO = ROOT / "webui" / "site", ROOT / "console" / "web", ROOT / "webui" / "demo"
FIXTURES = ROOT / "webui" / "fixtures" / "demo.json"
OUT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "docs" / "demo"
# The standalone console page (for the replayer), and the real decoder with its codec: not in the demo.
CONSOLE_SKIP = {"index.html", "app.js", "codec.wasm", "decoder-worker.js"}
CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; worker-src 'self'; "
       "form-action 'none'; base-uri 'none'")


def edit(path, *pairs):
    """Replaces each old text, which must be there exactly once."""
    s = path.read_text()
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            sys.exit(f"build_demo: {path.relative_to(OUT)}: {old!r} found {n} times, not once")
        s = s.replace(old, new)
    path.write_text(s)


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(SITE, OUT)
    (OUT / "console").mkdir()
    for f in sorted(CONSOLE.iterdir()):
        if f.is_file() and f.name not in CONSOLE_SKIP:
            shutil.copy2(f, OUT / "console" / f.name)
    shutil.copy2(DEMO / "screen-worker.js", OUT / "console" / "decoder-worker.js")
    for name in ("backend.js", "console-server.js", "demo.js", "mobile.js"):
        shutil.copy2(DEMO / name, OUT / "js" / name)
    shutil.copy2(DEMO / "demo.css", OUT / "demo.css")
    shutil.copy2(DEMO / "mobile.html", OUT / "mobile.html")

    data = json.loads(FIXTURES.read_text())
    shutil.copy2(FIXTURES, OUT / "demo.json")
    # Static answers of the requests that are not api.js's queue: preview picture, log exports, relay state, language index.
    (OUT / "capconsole").mkdir()
    shutil.copy2(DEMO / "scapture0.png", OUT / "capconsole" / "scapture0.png")
    (OUT / "csvdata").mkdir()
    for n in ("eventLogEntriesCSV", "racLogEntriesCSV"):
        (OUT / "csvdata" / f"{n}.csv").write_text(data.get(n, ""))
    (OUT / "public").mkdir()
    (OUT / "public" / "relay.json").write_text(json.dumps({"port": 5901, "configured": 5901}) + "\n")
    (OUT / "langpack").mkdir()
    (OUT / "langpack" / "index.json.gz").write_bytes(gzip.compress(b'{"langs":[],"help":[]}\n', mtime=0))

    js = OUT / "js"
    edit(js / "api.js",
         ("import { WRITABLE } from './forms.js';\n", "import { WRITABLE } from './forms.js';\nimport { demoFetch } from './backend.js';\n"),
         ("const r = await fetch(path, {", "const r = await demoFetch(path, {"),
         ("export const CSV = { sel: '/csvdata?get=eventLogEntriesCSV', rac: '/csvdata?get=racLogEntriesCSV' };",
          "export const CSV = { sel: 'csvdata/eventLogEntriesCSV.csv', rac: 'csvdata/racLogEntriesCSV.csv' };"),
         ("export const PREVIEW_IMAGE = '/capconsole/scapture0.png';", "export const PREVIEW_IMAGE = 'capconsole/scapture0.png';"))
    edit(js / "relayport.js", ("fetch('/public/relay.json',", "fetch('public/relay.json',"))
    edit(js / "app.js",
         ("import { RELAY_DEFAULT, relayState, relayUrl } from './relayport.js';\n",
          "import { RELAY_DEFAULT, relayState, relayUrl } from './relayport.js';\nimport { demoSocket } from './console-server.js';\n"),
         ("mediaSettings: '#/vkvmconfig', openMedia };\n", "mediaSettings: '#/vkvmconfig', openMedia };\n    o.socket = demoSocket();\n"),
         # no virtual media in the demo: it needs the relay's own connection
         ("if (can(64)) o.mediaUrl = relayUrl(p);", "/* no virtual media in the demo */"))
    edit(OUT / "index.html",
         ('<meta charset="utf-8">\n', f'<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="{CSP}">\n'),
         ('<link rel="stylesheet" href="style.css">\n', '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="demo.css">\n'),
         ('<script type="module" src="js/app.js"></script>\n', '<script type="module" src="js/app.js"></script>\n<script type="module" src="js/demo.js"></script>\n'),
         ('<div id="app"></div>', '<div id="demo-banner" class="demo-banner" role="note"></div>\n<div id="app"></div>'))
    print(f"{OUT.relative_to(ROOT) if OUT.is_relative_to(ROOT) else OUT}: {sum(1 for f in OUT.rglob('*') if f.is_file())} files")


if __name__ == "__main__":
    main()
