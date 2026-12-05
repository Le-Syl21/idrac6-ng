// Browser test of the language choice and the help, with the packs of the user.
// See langpack/test/run.sh. Screenshots go to SHOTS: they show texts of the firmware, they are never committed.
import { chromium } from '/node_modules/playwright/index.mjs';
const URL_ = process.env.URL || 'http://127.0.0.1:8610/', SHOTS = process.env.SHOTS;
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const b = await chromium.launch(); const errors = [];
const open = async (o = {}) => { const c = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', ...o }); const p = await c.newPage(); p.setDefaultTimeout(8000); p.reqs = [];
  p.on('request', (r) => p.reqs.push(new URL(r.url()).pathname)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); }); p.on('pageerror', (e) => errors.push(e.stack)); return p; };
const until = async (p, f, ms = 10000) => { const t = Date.now(); while (!(await p.evaluate(f).catch(() => false))) { if (Date.now() - t > ms) throw new Error(`timeout: ${f}`); await p.waitForTimeout(30); } };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
const login = async (p) => { await p.fill('#user', 'demo'); await p.fill('#password', 'demo'); await p.press('#password', 'Enter'); await ready(p); };
const ready = async (p) => { await until(p, () => document.querySelector('#content h1') && !document.querySelector('.wait') && !document.documentElement.hasAttribute('data-busy')); await p.waitForTimeout(150); };
const go = async (p, id) => { await p.evaluate((x) => { location.hash = x; }, `#/${id}`); await ready(p); };
const loaded = async (p) => { await until(p, () => document.querySelectorAll('.langsel option').length === 7); };
const choose = async (p, c) => { await p.selectOption('.langsel', c); await p.waitForTimeout(120); };
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

// the language of the browser
for (const [loc, want] of [['de-AT', 'de'], ['zh-TW', 'zh-Hans'], ['ja-JP', 'ja'], ['es-MX', 'es'], ['fr-CA', 'fr'], ['it-IT', 'en']]) {
  const p = await open({ locale: loc }); await p.goto(URL_); await until(p, () => document.querySelector('#user')); ok(await p.getAttribute('html', 'lang') === want, `${loc} -> ${await p.getAttribute('html', 'lang')}`);
  ok(await p.inputValue('.langsel') === 'auto', `${loc} automatic`); await p.context().close();
}
let p = await open(); await p.goto(URL_); await loaded(p);
ok((await p.locator('.langsel option').allTextContents()).slice(1).join() === 'English,Français,Deutsch,Español,日本語,中文', 'own names');
// nothing lost on the login page, no request
await p.fill('#user', 'some one'); await p.fill('#password', 'secret'); await p.fill('#domain', 'example'); let r = p.reqs.length;
for (const c of ['de', 'ja', 'zh', 'es', 'fr']) { await p.focus('.langsel'); await choose(p, c); ok(await p.inputValue('#user') === 'some one' && await p.inputValue('#password') === 'secret' && await p.inputValue('#domain') === 'example', `${c}: login fields kept`);
  ok(await p.inputValue('.langsel') === c, `${c} chosen`); ok(await p.evaluate(() => document.activeElement.className) === 'langsel', `${c} focus`); ok(await wide(p) <= 0, `${c} login width`); await shot(p, `login-${c}`); }
ok(p.reqs.length === r, `no request on a switch: ${p.reqs.slice(r)}`);
// keyboard
await p.focus('.langsel'); await p.keyboard.press('End'); await p.waitForTimeout(150);
ok(await p.getAttribute('html', 'lang') === 'zh-Hans', 'keyboard choice'); ok(await p.locator('.langbar select').count() === 1 && await p.locator('.langbar button').count() === 0, 'one control');
await p.reload(); await loaded(p); ok(await p.getAttribute('html', 'lang') === 'zh-Hans', 'choice remembered'); await choose(p, 'auto'); ok(await p.getAttribute('html', 'lang') === 'en', 'automatic again');
await login(p); await loaded(p);
// a page: scroll, fields, unfolded parts and steps stay, nothing is asked
await go(p, 'network'); await p.evaluate(() => { for (const e of document.querySelectorAll('#content input')) e.disabled = false; });
await p.fill('#content input[type=text] >> nth=1', 'typed'); await p.evaluate(() => { const c = document.querySelector('#content input[type=checkbox]'); c.checked = !c.checked; scrollTo(0, 300); });
const state = () => p.evaluate(() => [document.querySelectorAll('#content input[type=text]')[1].value, document.querySelector('#content input[type=checkbox]').checked, scrollY, location.hash].join());
const s0 = await state(); r = p.reqs.length;
for (const c of ['de', 'ja', 'zh', 'es', 'fr', 'en']) { await p.evaluate((x) => { const e = document.querySelector('.langsel'); e.value = x; e.dispatchEvent(new Event('change')); }, c); await p.waitForTimeout(80); ok(await state() === s0, `${c}: ${await state()} instead of ${s0}`); ok(await wide(p) <= 0, `${c} width`); }
ok(p.reqs.length === r, `no request: ${p.reqs.slice(r)}`);
await go(p, 'admgmt'); await p.locator('[data-f=ADCertValidationEnabled]').uncheck(); await p.click('#content .buttons button.main'); const step = await p.textContent('.step'); await choose(p, 'de'); ok(await p.textContent('.step') !== step && /2/.test(await p.textContent('.step')), 'step kept');
// every page in every language: nothing wider than the window, no text left out
for (const [c, w] of [['de', 1280], ['es', 1280], ['ja', 1280], ['zh', 1280], ['fr', 1280], ['de', 390], ['ja', 390]]) {
  await p.setViewportSize({ width: w, height: 900 }); await choose(p, c);
  const ids = await p.evaluate(async () => Object.entries((await import('/js/pages.js')).PAGES).map(([k, x]) => (x.param ? `${k}/2` : k)));
  for (const id of ids) { await go(p, id); const o = await wide(p); ok(o <= 0, `${c} ${w} ${id}: ${o} px too wide`); ok(!/undefined|\[object/.test(await p.evaluate(() => document.querySelector('#content').innerText)), `${c} ${id} text`); if (['sysSummary', 'network'].includes(id)) await shot(p, `page-${c}-${w}-${id}`); }
}
await p.setViewportSize({ width: 1280, height: 900 });
// the help
await go(p, 'sel'); await choose(p, 'fr'); await p.click('.helpbtn'); await until(p, () => document.querySelector('#help-title')?.textContent); ok(await p.evaluate(() => fetch('langpack/index.json.gz').then((x) => new Response(x.body.pipeThrough(new DecompressionStream('gzip'))).text()).then((x) => !/dkm/i.test(x))), 'no key manager page');
ok(await p.evaluate(() => document.activeElement.id) === 'help-title', 'focus in the help'); await shot(p, 'help-fr');
const q0 = p.reqs.length; for (const c of ['de', 'ja', 'zh']) { await choose(p, c); await p.waitForTimeout(400); ok(await p.locator('.helptext').count() === 1, `${c} help`); await shot(p, `help-${c}`); }
ok(p.reqs.slice(q0).every((x) => /^\/langpack\/help\//.test(x)), 'only the help of the language is loaded');
for (const [c, w] of [['ja', 'ログ'], ['zh', '日志'], ['fr', 'journal'], ['de', 'zertifikat']]) { await choose(p, c); await p.waitForTimeout(300); await p.fill('#help-q', w); await p.waitForTimeout(500); ok(await p.locator('.helpresults li').count() > 2, `${c} search`); ok(await p.locator('.helpresults mark').count() > 0, `${c} marked`); await shot(p, `search-${c}`);
  await p.fill('#help-q', 'zzzzzz'); await p.waitForTimeout(300); ok(await p.locator('.helpresults li').count() === 0 && await p.textContent('.helpstatus') !== '', `${c} nothing found`); await p.fill('#help-q', ''); await p.waitForTimeout(250); }
await p.fill('#help-q', 'zert'); await p.waitForTimeout(400); await p.click('.helpresults a >> nth=0'); await p.waitForTimeout(200); ok(await p.locator('.helptext').count() === 1, 'result opens');
await p.keyboard.press('Escape'); ok(await p.locator('.helppanel').count() === 0, 'Escape closes');
// every help page in every language through the viewer
for (const c of ['en', 'fr', 'de', 'es', 'ja', 'zh']) { const x = await p.evaluate(async (l) => {
  const { safe } = await import('/js/help.js'), { fetchJson } = await import('/js/langs.js'); const d = await fetchJson(`langpack/help/${l}.json`); const out = { n: 0, short: [], bad: [] };
  for (const [k, q] of Object.entries(d.pages)) { out.n++; const e = document.createElement('div'); e.append(safe(q.h, () => {})); const src = new DOMParser().parseFromString(q.h, 'text/html').body.textContent.replace(/\s/g, ''); const got = e.textContent.replace(/[\s✓✕]/g, '');
    if (got.length < src.length * 0.99) out.short.push(k); if (e.querySelector('script,style,img,iframe,[style],[onclick]') || [...e.querySelectorAll('a')].some((y) => y.getAttribute('href') !== '#')) out.bad.push(k); }
  return out; }, c); ok(x.n > 80 && !x.short.length && !x.bad.length, `${c} viewer ${JSON.stringify(x)}`); }
const before = errors.length;
// hostile fragments, also through the viewer alone
const evil = await p.evaluate(async () => { const { safe } = await import('/js/help.js'); window.hit = 0; const e = document.createElement('div');
  e.append(safe('<p onclick="hit=1">a<img src=x onerror="hit=1"><script>hit=1</script><svg><a href="javascript:hit=1"><p>b</p></a></svg><a href="javascript:hit=1">c</a><a href="https://example.com">d</a><iframe src="//x"></iframe><style>*{}</style><form action="//x"><input></form><math><mtext><p>e</p></mtext></math><h2 id="app">t</h2><a data-help="../x">f</a><template><b>g</b></template></p>', () => {}));
  document.body.append(e); for (const x of e.querySelectorAll('*')) x.click(); await new Promise((z) => setTimeout(z, 100)); const r = { hit: window.hit, html: e.innerHTML }; e.remove(); return r; });
ok(evil.hit === 0 && !/script|onerror|javascript|img|iframe|style|form|input|example|id=/.test(evil.html), `hostile: ${evil.html}`);
errors.length = before; // the parser reports the hostile <style>
// print
await p.click('.helpbtn'); await until(p, () => document.querySelector('.helptext')); await p.evaluate(() => { window.print = () => {}; }); await p.emulateMedia({ media: 'print' }); await p.evaluate(() => document.documentElement.setAttribute('data-print', 'help')); ok(!(await p.locator('#app').isVisible()) && await p.locator('.helptext').isVisible(), 'print'); await p.emulateMedia({ media: 'screen' });
// phone, dark
const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', locale: 'ja-JP' }); await m.goto(URL_); await loaded(m); ok(await m.locator('.langsel').isVisible() && await wide(m) <= 0, 'the list on the login page'); await shot(m, 'phone-login');
await login(m); await loaded(m); await go(m, 'sysSummary'); ok(await m.evaluate(() => { const r = document.querySelector('.langsel').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.height >= 36; }), 'list inside the page, big enough to touch'); await shot(m, 'phone-menu');
await m.selectOption('.langsel', 'de'); await m.waitForTimeout(150); ok(await m.getAttribute('html', 'lang') === 'de', 'phone choice'); await m.click('.helpbtn'); await until(m, () => document.querySelector('.helptext')); ok(await wide(m) <= 0, 'help width'); await shot(m, 'phone-help-de');
// missing packs: not listed
const q = await open(); await q.route('**/langpack/**', (z) => (/lang\/(ja|zh)/.test(z.request().url()) ? z.fulfill({ status: 404 }) : z.continue())); await q.goto(URL_); await until(q, () => document.querySelectorAll('.langsel option').length === 5); await q.waitForTimeout(500); ok((await q.locator('.langsel option').allTextContents()).slice(1).join() === 'English,Français,Deutsch,Español', 'missing packs are not listed');
const z = await open({ locale: 'fr-FR' }); await z.route('**/langpack/**', (y) => y.fulfill({ status: 404 })); await z.goto(URL_); await until(z, () => document.querySelectorAll('.langsel option').length === 3); ok(await z.getAttribute('html', 'lang') === 'fr' && await z.locator('.helpbtn').count() === 0, 'no pack at all');
// no DecompressionStream: nothing is asked, English, no help, no error
{ const at = errors.length, x = await open({ locale: 'de-DE' }); await x.addInitScript(() => { delete window.DecompressionStream; }); await x.goto(URL_); await login(x); await go(x, 'network'); ok(await x.getAttribute('html', 'lang') === 'en' && await x.locator('.helpbtn').count() === 0, 'no DecompressionStream: English, no help');
  ok(!x.reqs.some((y) => /langpack/.test(y)), 'no pack asked'); await x.fill('#search', 'vlan'); ok(await x.locator('.opt').count() > 1 && errors.length === at, 'it works, no error'); await x.context().close(); }
// our own texts: complete, listed only with the pack
{ const x = await open(); await x.goto(URL_); await loaded(x); for (const c of ['de', 'es', 'ja', 'zh']) { const miss = await x.evaluate(async (l) => { const { OWN } = await import(`/js/own/${l}.js`), { fetchJson } = await import('/js/langs.js'); const d = await fetchJson(`langpack/lang/${l}.json`); const sym = /^[#. <>A-Z-]+$|^# |kbps|^<|^(Menu|Video|Web)$/; return d.missing.filter((k) => !OWN[k] && !sym.test(k)); }, c); ok(!miss.length, `${c} own texts: ${miss}`); } await x.context().close(); }
const real = errors.filter((e) => !/404/.test(e) && !/WebSocket connection to '.*:\d+\/ws' failed/.test(e)); // no relay here ok(!real.length, `console: ${[...new Set(real)].slice(0, 5).join(' | ')}`);
console.log(`${n} checks, ${bad} failed`); await b.close(); process.exit(bad ? 1 : 0);
