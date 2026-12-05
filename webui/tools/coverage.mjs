// node coverage.mjs [work/webapi.json]: what the original pages read and write, against site/js.
// Prints a report; exit 1 when a page or a get is neither present nor listed below with its reason.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), js = join(here, '../site/js');
const { PAGES, TREE, getsOf, setsOf, rowsOf } = await import(join(js, 'pages.js'));
const { SETS } = await import(join(js, 'sets.js'));
const inv = JSON.parse(readFileSync(process.argv[2] || join(here, '../../work/webapi.json'), 'utf8'));

const LEFT_PAGES = { // reason
  'config-IPSec.html': 'prototype that no page links', 'config-Network-Adv.html': 'prototype that no page links', 'uploadADCACert.html': 'not linked, step 1 of admgmt replaces it',
  'debug.html': 'not linked, page of the developers', 'timeoutProxy.html': 'hidden frame that counts the idle time: the 401 answer is used instead',
  'start.html': 'redirection to the login page', 'helpProxy.html': 'the help files are text of the maker', 'login.html': 'app.js', 'index.html': 'frames: app.js', 'globalnav.html': 'frames: app.js',
  'snb.html': 'frames: app.js', 'lsnb.html': 'frames: app.js (logout)', 'treelist.html': 'frames: app.js', 'title.html': 'frames: app.js', 'logo.html': 'frames: app.js', 'hline.html': 'frames: app.js',
  'about.html': 'app.js', 'support.html': 'app.js', 'sclogin.html': 'smart card login needs the plug-in', 'ssologin.html': 'single sign-on needs a Kerberos domain', 'adlogin.html': 'single sign-on',
  '1ogin.html': 'alias of the login page', 'platTrapDest.html': 'same fields as lpefdest, only linked from there', 'sysSummary.html': 'frame around sysSummaryData.html',
  'functions.js': 'shared library: its names are asked by network, services, vkvmconfig and remotesyslog', 'sensors.jsesp': 'shared library of the sensor pages', 'sysSummary.jsesp': 'shared library of the summary' };
const LEFT_GETS = { racLogEntriesCSV: 'breaks the server through /data: downloaded by /csvdata (api.js CSV)', eventLogEntriesCSV: 'breaks the server through /data: downloaded by /csvdata (api.js CSV)' };
const RAW = {
  vmStart: 'answers a Java start file, not XML: would shift the server', captureFile: 'answers a Java start file, not XML: would shift the server', consolepreview: 'api.js preview()',
  textdata: 'raw answer', bindata: 'raw answer', serverCSR: 'raw answer', logout: 'GET /data/logout in api.js', KMCcommonName: 'key management: no page links it on this model, and it crashes the server in QEMU',
  kmcCerDownload: 'raw answer', viewer: 'Java', };

const used = new Map(); const add = (n, p) => used.set(n, [...(used.get(n) || []), p]);
for (const [id, p] of Object.entries(PAGES)) {
  for (const n of [...getsOf(p, '2'), ...(p.more || []).flat(), ...(p.retry || []), ...rowsOf(p).flatMap((o) => o.read || [])]) add(n.replace(/\(.*/, ''), id);
  const walk = (o) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { for (const n of o.read || []) add(n, id); Object.values(o).forEach((x) => typeof x === 'object' && walk(x)); } };
  walk(p);
}
for (const n of ['diagArp', 'diagIfconfig', 'diagNetStat', 'diagPing', 'diagGetTraceLog']) add(n, 'diagnostics');
const custom = readFileSync(join(js, 'custom.js'), 'utf8') + readFileSync(join(js, 'app.js'), 'utf8') + readFileSync(join(js, 'render.js'), 'utf8') + readFileSync(join(js, 'pages.js'), 'utf8');
const dellOf = new Map(); for (const [id, p] of Object.entries(PAGES)) dellOf.set(p.dell, id);

// pages
const inTree = new Set(TREE.flatMap((n) => n.tabs.flatMap((t) => t.pages.map(([id]) => id))));
const pages = new Set(Object.values(inv.names).flatMap((x) => [...(x.get || []), ...(x.set || [])]));
let bad = 0, donePages = 0; const leftPages = [];
for (const p of [...pages].sort()) { if (dellOf.has(p)) donePages++; else { leftPages.push(`${p}: ${LEFT_PAGES[p] || 'NO REASON'}`); if (!LEFT_PAGES[p]) bad++; } }
// gets
let wired = 0; const inside = [], left = [];
const reads = Object.entries(inv.names).filter(([, x]) => x.get?.length);
for (const [n, x] of reads) {
  if (used.has(n)) { wired++; continue; }
  if (new RegExp(`['"\`(]${n}['"\`)]`).test(custom)) { inside.push(n); continue; }
  const why = LEFT_GETS[n] || RAW[n] || (x.get.every((p) => LEFT_PAGES[p]) ? `only on ${x.get.join(', ')}: ${LEFT_PAGES[x.get[0]]}` : null);
  left.push(`${n} (${x.get.join(', ')}): ${why || 'NO REASON'}`); if (!why) bad++;
}
// names asked here that the original pages do not ask
const extra = [...used.keys()].filter((n) => !inv.names[n]?.get?.length);
// sets
const wantSets = Object.entries(inv.names).filter(([, x]) => x.set?.length).map(([n]) => n);
const noEntry = wantSets.filter((n) => !SETS[n]); bad += noEntry.length;
const placed = new Set(Object.values(PAGES).flatMap(setsOf)); for (const n of custom.matchAll(/data-set': '([^']+)'|set: '([^']+)'/g)) (n[1] || n[2]).split(' ').forEach((y) => placed.add(y));
const unknownSets = [...placed].filter((n) => !SETS[n]);
console.log(`pages of the original in the inventory: ${pages.size}, here: ${donePages} (${Object.keys(PAGES).length} pages in all, ${inTree.size} in the tree), left out: ${leftPages.length}`);
leftPages.forEach((l) => console.log(`  ${l}`));
console.log(`gets read by original pages: ${reads.length}, asked by a page here: ${wired}, read inside another answer or by code: ${inside.length}, left out: ${left.length}`);
console.log(`  inside: ${inside.join(' ')}`); left.forEach((l) => console.log(`  ${l}`));
console.log(`names asked here only: ${extra.join(' ') || 'none'}`);
console.log(`sets of the original: ${wantSets.length}, listed in sets.js: ${wantSets.length - noEntry.length} (+ ${Object.keys(SETS).length - wantSets.length} more: uploads, and names built by scripts), attached to a control: ${wantSets.filter((n) => placed.has(n)).length}, without an entry: ${noEntry.join(' ') || 'none'}`);
console.log(`  attached to no control: ${wantSets.filter((n) => !placed.has(n)).join(' ')}`);
console.log(`names on controls without an entry in sets.js: ${unknownSets.join(' ') || 'none'}`);
const size = (d) => readdirSync(d, { withFileTypes: true }).reduce((s, f) => s + (f.isDirectory() ? size(join(d, f.name)) : readFileSync(join(d, f.name)).length), 0);
console.log(`size of site/: ${size(join(here, '../site'))} bytes`);
process.exit(bad ? 1 : 0);
