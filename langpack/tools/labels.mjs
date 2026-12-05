// labels.mjs SITE: every English label of the web pages (the keys of i18n.js), with the pages where it
// stands and the original page of each. JSON on stdout. Needs a Node that reads .js as modules (22.7 or later).
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const site = process.argv[2], load = (n) => import(pathToFileURL(`${site}/js/${n}.js`).href);
const { PAGES, TREE } = await load('pages'), { FR } = await load('fr');
// A key has '#' for its digits, unless the text itself is a key.
const keyOf = (s) => { const m = /^(\d+): (.+)$/.exec(s); if (m) return keyOf(m[2]); return FR[s] === undefined && /\d/.test(s) ? s.replace(/\d+/g, '#') : s; };
const out = {};
const add = (s, page) => {
  if (typeof s !== 'string' || !/[A-Za-z]{2}/.test(s)) return;
  const k = keyOf(s); (out[k] ||= new Set()).add(page);
};
const TEXT = ['title', 'label', 'note', 'foot', 'text', 'hint', 'unit', 'head', 'empty', 'other', 'label2'];
const walk = (o, page) => {
  if (Array.isArray(o)) { for (const x of o) walk(x, page); return; }
  if (!o || typeof o !== 'object') return;
  for (const k of TEXT) if (typeof o[k] === 'string') add(o[k], page);
  for (const c of o.cols || []) add(c[0], page);
  for (const g of o.grid || []) add(g, page);
  if (o.ctl && o.options) for (const p of Array.isArray(o.options) ? o.options : Object.entries(o.options)) add(p[1], page);
  for (const k of ['sections', 'steps', 'panels', 'rows', 'lines', 'buttons', 'links', 'choice', 'tabs']) if (o[k]) walk(o[k], page);
  if (!o.ctl && Array.isArray(o.options)) walk(o.options, page);
};
for (const [id, p] of Object.entries(PAGES)) walk(p, id);
for (const n of TREE) { add(n.label, 'frame'); for (const x of n.tabs) { add(x.label, 'frame'); for (const [id, l] of x.pages) add(l, id); } }
// Texts of the code: literal arguments of t(), and the strings of its tables that are known keys.
for (const f of readdirSync(`${site}/js`).filter((n) => n.endsWith('.js') && !['fr.js', 'pages.js', 'sets.js', 'i18n.js'].includes(n))) {
  const src = readFileSync(`${site}/js/${f}`, 'utf8');
  for (const m of src.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) add(m[1].replace(/\\(.)/g, '$1'), f);
  for (const m of src.matchAll(/'((?:[^'\\]|\\.)*)'/g)) { const s = m[1]; if (FR[keyOf(s)] !== undefined || /^[A-Z][a-z]+( [a-z]+)*$/.test(s) && f === 'fmt.js') add(s, f); }
}
for (const k of Object.keys(FR)) out[k] ||= new Set();
const dell = Object.fromEntries(Object.entries(PAGES).map(([id, p]) => [id, p.dell || '']));
process.stdout.write(JSON.stringify({ pages: dell, steps: Object.fromEntries(Object.entries(PAGES).filter(([, p]) => p.steps).map(([id, p]) => [id, p.steps.length])),
  labels: Object.fromEntries(Object.keys(out).sort().map((k) => [k, [...out[k]].sort()])), fr: FR }, null, 1) + '\n');
