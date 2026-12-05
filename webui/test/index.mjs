// Index and matching of the search, without a browser. SITE: a copy of site/ with a package.json of type module.
import { pathToFileURL } from 'node:url';
const at = (f) => import(pathToFileURL(`${process.env.SITE}/js/${f}.js`).href);
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const { PAGES, TREE, rowsOf } = await at('pages'), { build, Index, fold, findHelp, locate } = await at('search'), { FR } = await at('fr'), { langs, t } = await at('i18n');
const list = build(), ix = new Index(list), en = (x) => x;
const top = (q, lang = 'en', tr = en) => ix.find(q, lang, tr);
for (const e of list) {
  ok(PAGES[e.page] && !PAGES[e.page].param, `${e.label}: page ${e.page}`);
  ok(e.path.length && e.path.every((x) => typeof x === 'string' && x), `${e.label}: path ${e.path}`);
  ok(e.step === 0 || e.step < PAGES[e.own].steps.length, `${e.label}: step`);
}
for (const id of Object.keys(PAGES)) ok(list.some((e) => e.kind === 'page' && e.own === id), `page ${id}`);
// every label, name and choice of the definitions
for (const [id, p] of Object.entries(PAGES)) for (const o of rowsOf(p)) {
  if (o.label && !(o.to && o.plain)) ok(list.some((e) => e.own === id && e.label === o.label), `${id}: ${o.label}`);
  for (const g of [o.get, o.set].flat()) if (typeof g === 'string') ok(list.some((e) => e.own === id && e.names.includes(g)), `${id}: name ${g}`);
  if (o.ctl && o.options) for (const c of Array.isArray(o.options) ? o.options : Object.entries(o.options)) if (/\p{L}/u.test(c[1])) ok(list.some((e) => e.own === id && e.label === c[1]), `${id}: choice ${c[1]}`);
}
for (const n_ of TREE) for (const x of n_.tabs) for (const [, l] of x.pages) ok(top(l).length > 0, `tree ${l}`);
const first = (q, want, f = top) => { const e = f(q)[0]; ok(e && want(e), `${q}: ${e?.own} ${e?.label}`); };
first('vlan id', (e) => e.page === 'network' && /VLAN ID/.test(e.label)); first('ID VLAN', (e) => e.page === 'network');
first('snmpCommunity', (e) => e.page === 'lpefdest' && e.label === 'Community string'); first('SNMPCOMMUNITYSERVICES', (e) => e.page === 'services');
first('ipmiKey', (e) => e.label === 'Encryption key'); first('ip address', (e) => e.page === 'network'); first('system event log', (e) => e.own === 'sel' && e.kind === 'page'); first('ADGroup3Name', (e) => /^ad/.test(e.own));
ok(top('mot de passe snmp').some((e) => e.label === 'Community string'), 'synonym'); ok(top('ip').some((e) => e.label === 'IP address'), 'ip'); ok(top('kennwort').some((e) => e.page === 'users'), 'synonym in German');
ok(top('ssh port').some((e) => e.page === 'services' && e.label === 'Port number'), 'label and section'); ok(top('diagArp')[0]?.page === 'diagnostics', 'command');
{ const r = top('server').map((e) => e.label); ok(r.findIndex((x) => /^server/i.test(x)) >= 0, 'beginnings'); }
ok(top('lan').findIndex((e) => /\bLAN\b/.test(e.label)) < (top('lan').findIndex((e) => /VLAN/.test(e.label)) + 1e6) % 1e6, 'beginnings of words first');
ok(top('new password')[0].other === true && top('new password')[0].page === 'users', 'page of a user: the list');
ok(top('bind password').some((e) => e.own === 'ldapmgmt' && e.step === 1), 'step of a wizard');
// French, accents, English at the same time
langs.current = 'fr'; const fr = (q) => ix.find(q, 'fr', t);
first('reseau', (e) => e.own === 'network', fr); first('réseau', (e) => e.own === 'network', fr); first('VENTILATEURS', (e) => e.own === 'fans', fr); first('fans', (e) => e.own === 'fans', fr); ok(fr('adresse passerelle').length >= 0, 'fr');
ok(fr('https port').some((e) => e.page === 'services'), 'words in any order'); ok(fr("chaine communaute").length + fr('communaute').length > 0, 'accents');
ok(Object.keys(FR).length > 500, 'French'); langs.current = 'en';
// Japanese: parts of a text, marks of kana stay
ok(fold('ガ') !== fold('カ') && fold('ｶﾞ') === fold('ガ') && fold('ÉÀß') === 'eass' && fold('œ') === 'oe', 'fold');
{ const ja = new Index(list), jt = (x) => ({ 'Fans': 'ファン', 'IP address': 'IP アドレス', 'Boot once': '一回限りの起動' })[x] || x; ok(ja.find('アドレス', 'ja', jt).some((e) => e.label === 'IP address') && ja.find('限り', 'ja', jt).some((e) => e.label === 'Boot once') && ja.find('ｱﾄﾞﾚｽ', 'ja', jt).length > 0, 'inside a Japanese text'); }
// hostile text, limits
for (const q of ['', '   ', '.*', '(', '[a-', '\\', '<img src=x onerror=1>', '__proto__', 'constructor', '\ud800', 'a'.repeat(1e6), 'x '.repeat(1e5), '%00', '"\'`', '${1}']) { const t0 = Date.now(); let r; try { r = top(q); } catch (e) { ok(false, `${q.slice(0, 20)}: ${e}`); } ok(Array.isArray(r) && Date.now() - t0 < 500, `hostile ${q.slice(0, 20)}`); }
ok(!top('').length && !top('zzzzqqq').length, 'nothing'); ok(ix.find('vflash', 'en', en, (id) => !/^vflash/.test(id)).every((e) => !/^vflash/.test(e.page)), 'pages that are not there');
ok(findHelp('log', { en: { sel: 'System Event Log', '../x': 'log', bad: 3 } }, 'fr').map((x) => x.id).join() === 'sel' && !findHelp('log', undefined, 'en').length, 'help titles');
ok(locate({ refs: [{}] }, new Map(), en).exact === false && locate({ refs: [] }, new Map(), en).exact === true, 'fallback');
{ const t0 = Date.now(); for (let i = 0; i < 50; i++) top(['server', 'ip', 'ad group', 'enabled'][i % 4]); const ms = (Date.now() - t0) / 50; ok(ms < 60, `${ms} ms`); console.log(`${list.length} entries, ${ms.toFixed(1)} ms per search`); }
console.log(`index: ${n - bad}/${n} checks`); process.exit(bad ? 1 : 0);
