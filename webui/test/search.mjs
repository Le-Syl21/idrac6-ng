// Browser test of the search on fixtures. With packs (work/langpack) also in the other languages and the help.
import { chromium } from '/node_modules/playwright/index.mjs';
const URL_ = process.env.URL || 'http://127.0.0.1:8610/', SHOTS = process.env.SHOTS;
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const b = await chromium.launch(); const errors = [];
const open = async (o = {}) => { const c = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', ...o }); const p = await c.newPage(); p.setDefaultTimeout(8000); p.reqs = [];
  p.on('request', (r) => p.reqs.push(r.url())); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); }); p.on('pageerror', (e) => errors.push(e.stack)); return p; };
const until = async (p, f, ms = 10000) => { const t = Date.now(); while (!(await p.evaluate(f).catch(() => false))) { if (Date.now() - t > ms) throw new Error(`timeout: ${f}`); await p.waitForTimeout(30); } };
const ready = async (p) => { await until(p, () => document.querySelector('#content h1') && !document.querySelector('.wait') && !document.documentElement.hasAttribute('data-busy')); await p.waitForTimeout(100); };
const login = async (p) => { await p.goto(URL_); await p.fill('#user', 'demo'); await p.fill('#password', 'demo'); await p.press('#password', 'Enter'); await ready(p); };
const go = async (p, id) => { await p.evaluate((x) => { location.hash = x; }, `#/${id}`); await ready(p); };
const post = (p, cmd) => p.evaluate(async (c) => (await fetch(`/test/${c}`, { method: 'POST' })).text(), cmd);
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const active = (p) => p.evaluate(() => { const e = document.activeElement; return e.id || e.className || e.localName; });
const choose = async (p, c) => { await p.selectOption('.langsel', c); await p.waitForTimeout(120); };
const hit = (p) => p.evaluate(() => { const e = document.querySelector('.hit'); if (!e) return null; const r = e.getBoundingClientRect(); return { text: e.textContent, on: r.top >= 0 && r.bottom <= innerHeight, focus: document.activeElement === e }; });

const p = await open(); await login(p);
// shortcuts
await p.keyboard.press('/'); ok(await active(p) === 'search' && await p.inputValue('#search') === '', '/ opens'); await p.keyboard.press('Escape');
await p.keyboard.press('Control+k'); ok(await active(p) === 'search', 'Ctrl+K opens'); await p.keyboard.type('a/b'); ok(await p.inputValue('#search') === 'a/b', '/ in the field is a letter'); await p.fill('#search', '');
await go(p, 'diagnostics'); await p.focus('#cmd'); await p.keyboard.type('/'); ok(await p.inputValue('#cmd') === '/' && await active(p) === 'cmd', 'not while typing'); await p.keyboard.press('Control+k'); ok(await active(p) === 'cmd', 'nor Ctrl+K');
// typing: no request at all
await go(p, 'sol'); await p.waitForTimeout(200); let r = p.reqs.length; await p.focus('#search'); await p.keyboard.type('snmpCommunity', { delay: 10 }); ok(p.reqs.length === r, `no request while typing ${p.reqs.slice(r)}`);
ok(await p.getAttribute('#search', 'aria-expanded') === 'true' && await p.locator('#search-list[role=listbox] [role=option]').count() >= 2, 'list'); ok(/^\d+ results$/.test(await p.textContent('.searchcount')), 'count said');
const sel = () => p.evaluate(() => { const a = document.getElementById('search').getAttribute('aria-activedescendant'); return a === document.querySelector('[role=option][aria-selected=true]')?.id ? a : `no ${a}`; });
ok(await sel() === 'opt-0', 'first one marked'); await p.keyboard.press('ArrowDown'); ok(await sel() === 'opt-1', 'down'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); ok(await sel() === `opt-${await p.locator('.opt').count() - 1}`, 'round'); await p.keyboard.press('ArrowDown');
await p.keyboard.press('Escape'); ok(await p.locator('.opt').count() === 0 && await p.inputValue('#search') === 'snmpCommunity' && await active(p) === 'search', 'Escape closes the list'); await p.keyboard.press('ArrowDown'); ok(await p.locator('.opt').count() > 1, 'down opens it again');
await p.keyboard.press('Enter'); await ready(p); ok(p.url().endsWith('#/lpefdest'), `page ${p.url()}`); { const x = await hit(p); ok(x && /Community string/.test(x.text) && x.on && x.focus, `row ${JSON.stringify(x)}`); } ok(await p.inputValue('#search') === '' && await p.locator('.opt').count() === 0, 'field cleared'); await shot(p, 'landing-en');
ok(p.reqs.slice(r).every((x) => /\/data\?get=|\/capconsole/.test(x)), 'only the reads of the page');
await p.waitForTimeout(3300); ok(await hit(p) === null, 'highlight ends');
await p.goBack(); await ready(p); ok(p.url().endsWith('#/sol') && await p.evaluate(() => document.activeElement.localName) === 'h1', 'browser back');
// Escape twice, focus back
await p.locator('.tabs a').first().focus(); await p.keyboard.press('/'); await p.keyboard.type('vlan'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); ok(await p.evaluate(() => !!document.activeElement.closest('.tabs')), 'focus goes back');
// click, below the fold, same page again
await p.fill('#search', 'vlan priority'); await p.click('.opt >> nth=0'); await ready(p); ok(p.url().endsWith('#/network') && /Priority/.test((await hit(p))?.text) && (await hit(p)).on, 'click, scrolled');
r = p.reqs.length; await p.fill('#search', 'nic mtu'); await p.click('.opt >> nth=0'); await p.waitForTimeout(150); ok(/MTU/.test((await hit(p))?.text) && (await hit(p)).on && p.reqs.length === r, 'on the same page: nothing is read again');
// refresh keeps the row, no jump
await p.click('[title=Refresh]'); await ready(p); ok(await p.locator('#content section').count() > 3, 'refresh');
// wizard, user pages, hidden rows, page left before its answer
await p.fill('#search', 'xGLBindPwd'); await p.locator('.opt', { hasText: 'Step 2 of 3' }).first().click(); await ready(p); ok(/Step 2 of 3/.test(await p.textContent('.step')) && /Bind password/.test((await hit(p))?.text), 'step of the wizard');
await p.fill('#search', 'ad group domain'); await p.locator('.opt', { hasText: 'Step 4b of 4' }).first().click(); await ready(p); ok(/4b/.test(await p.textContent('.step')), 'from wizard to wizard');
r = p.reqs.length; await p.fill('#search', 'xLDAPEnableMode'); await p.locator('.opt', { hasText: 'Step 2 of 3' }).first().click(); await ready(p);
await p.fill('#search', 'search filter'); await p.locator('.opt', { hasText: 'Step 2 of 3' }).first().click(); await ready(p); ok(/Search filter/.test((await hit(p))?.text), 'same step');
await p.fill('#search', 'confirm new password'); await p.click('.opt >> nth=0'); await ready(p); ok(p.url().endsWith('#/users') && /Choose a user/.test(await p.textContent('#landed')), 'user pages: the list');
await post(p, 'no-card'); await p.fill('#search', 'vfkAvailableSpace'); await p.locator('.opt', { hasText: 'Available space' }).first().click(); await ready(p); ok(p.url().endsWith('#/vflash') && /not shown on this machine/.test(await p.textContent('#landed')) && !(await p.textContent('#banner')), 'hidden row: said'); ok((await hit(p))?.focus, 'section has the focus'); await shot(p, 'hidden'); await post(p, 'inventory');
await go(p, 'fans'); ok(await p.textContent('#landed') === '', 'gone on the next page');
await post(p, 'slow-1200'); await p.evaluate(() => { location.hash = '#/network'; }); await p.waitForTimeout(150); await p.fill('#search', 'vlan priority'); await p.click('.opt >> nth=0'); await ready(p); ok(/Priority/.test((await hit(p))?.text), 'while its page is still read');
await post(p, 'slow-1200'); await p.evaluate(() => { location.hash = '#/lcd'; }); await p.waitForTimeout(150); await p.fill('#search', 'escape key'); await p.click('.opt >> nth=0'); await ready(p); ok(p.url().endsWith('#/serial') && /Escape key/.test((await hit(p))?.text), 'another page while one is read');
await p.fill('#search', 'recent work notes'); await p.click('.opt >> nth=0'); await ready(p); ok(/work notes/i.test((await hit(p))?.text), 'part that comes with a later answer');
// hostile text
for (const q of ['<img src=x onerror="document.title=1">', '<script>1</script>', '__proto__', '[(*', '\\u0000%s${7*7}']) { await p.fill('#search', q); ok(await p.locator('.search img, .search script').count() === 0 && await p.title() !== '1', q); } ok(/Nothing found/.test(await p.textContent('.searchcount')), 'nothing found');
await p.fill('#search', 'a'); await p.evaluate(() => { const i = document.getElementById('search'); i.value = 'é '.repeat(1e5); i.dispatchEvent(new Event('input')); }); ok(true, 'very long'); await p.fill('#search', ''); ok(await p.locator('.opt').count() === 0, 'empty');
await p.fill('#search', 'enabled'); ok(/Not all/.test(await p.textContent('.searchcount')) && await p.locator('[aria-labelledby=search-g1] .opt').count() === 60, 'many'); await p.fill('#search', '');
// a value is never in the index
for (const q of ['demo-secret', 'public-demo', 'DEMO123']) { await p.fill('#search', q); ok(await p.locator('[aria-labelledby=search-g1] .opt').count() === 0, `value ${q}`); } await p.fill('#search', '');
// every entry: its page, and its row or the note. Drawn here with the same code, from the same answers.
const x = await p.evaluate(async () => {
  const { build, locate, Index } = await import('/js/search.js'), { View } = await import('/js/render.js'), { PAGES, getsOf, setsOf } = await import('/js/pages.js'), { Api } = await import('/js/api.js'), { Answer } = await import('/js/xml.js');
  const api = new Api(), out = { row: 0, user: [], hidden: [], wrong: [], n: 0 }, list = build(), id = (y) => y;
  for (const [pid, page] of Object.entries(PAGES)) {
    const param = page.param ? '2' : ''; const gets = getsOf(page, param); const all = [];
    if (gets.length) all.push(await api.get(gets)); for (const m of page.more || []) all.push(await api.get(m));
    const root = document.createElementNS(null, 'root'); for (const a of all) for (const e of a.root.children) root.append(document.importNode(e, true));
    const a = new Answer(root), steps = page.steps || [page];
    steps.forEach((st, i) => {
      const view = new View({ can: () => true, busy: () => false, href: (q) => `#/${q}` }, a, '', setsOf(page)); view.param = param; const div = document.createElement('div'); document.body.append(div);
      if (page.options) div.append(view.links(page.options)); for (const s of st.sections) { const e = view.section(s); if (e) div.append(e); }
      for (const e of list.filter((y) => y.own === pid && y.step === i)) {
        out.n++; if (!new Index([e]).find(e.label, 'en', id).length) out.wrong.push(`not found by its label: ${e.label}`);
        const { el, exact } = locate(e, view.drawn, id);
        if (el && !div.contains(el)) out.wrong.push(`${pid}: ${e.label}: not on the page`);
        else if (exact && el) { out.row++; if (e.other) out.user.push(e.label);
          const opts = [...el.querySelectorAll('option, label, th, td, a, button, [aria-label]'), el].flatMap((y) => [y.textContent.trim(), y.getAttribute('aria-label') || '']); if (!opts.some((y) => y.includes(e.label)) && e.kind !== 'page') out.wrong.push(`${pid}: ${e.label} is not in ${el.textContent.slice(0, 60)}`); }
        else if (!exact && (!el || el.localName === 'section' || e.kind === 'choice')) out.hidden.push(`${pid}: ${e.label}`);
        else if (e.kind !== 'page') out.wrong.push(`${pid}: ${e.label}: nothing`);
        else out.row++;
      }
      div.remove();
    });
  }
  return out;
});
ok(!x.wrong.length, `entries: ${x.wrong.slice(0, 12).join('\n  ')}`); ok(x.row > 900 && x.row + x.hidden.length === x.n, `entries ${x.row} + ${x.hidden.length} of ${x.n}`);
console.log(`${x.n} entries: ${x.row} to their row or page (${x.user.length} of them by the list of users), ${x.hidden.length} hidden with these fixtures: ${x.hidden.join(' | ')}`);
// session over: nothing left
await post(p, 'expire'); await go(p, 'lcd').catch(() => {}); await until(p, () => !!document.querySelector('#user')); ok(await p.locator('#search').count() === 0, 'no search on the login page'); await p.keyboard.press('Control+k'); ok(await p.locator('#search').count() === 0, 'no shortcut there');
errors.splice(0, errors.length, ...errors.filter((x) => !/status of 401/.test(x)));
// widths and languages
const packs = (await p.evaluate(async () => (await import('/js/i18n.js')).langs.available)).length > 2;
const Q = { en: 'address', fr: 'adresse', de: 'adresse', es: 'direccion', ja: 'アドレス', zh: '地址' };
for (const [w, dark] of [[1280, false], [1100, false], [1000, false], [820, false], [761, true], [390, false], [360, true], [1280, true]]) {
  const q = await open({ viewport: { width: w, height: 844 }, colorScheme: dark ? 'dark' : 'light', hasTouch: w < 500 }); await login(q);
  for (const c of packs ? ['en', 'fr', 'de', 'es', 'ja', 'zh'] : ['en', 'fr']) {
    await choose(q, c); ok(await wide(q) <= 0, `${c} ${w}: ${await wide(q)} px too wide`);
    const head = await q.evaluate(() => { const out = []; const box = document.querySelector('.band').getBoundingClientRect(); for (const e of document.querySelectorAll('.band a, .band button, .band select, .band input')) { if (!e.offsetParent) continue; const r = e.getBoundingClientRect(); if (r.left < box.left - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1) out.push(e.className || e.textContent); } return { out, h: box.height, text: document.querySelector('.langsel').selectedOptions[0].textContent }; });
    ok(!head.out.length, `${c} ${w} header: ${head.out}`); if (w >= 1280) ok(head.h <= 64, `${c} ${w}: header on one line, ${head.h}`); ok(head.text.length > 1, 'current language shown');
    if (w >= 1001) await q.focus('#search'); else { await q.click('.searchbtn'); ok(await active(q) === 'search', `${w}: the button opens the field`); }
    await q.fill('#search', Q[c]); ok(await q.locator('.opt').count() > 3, `${c} ${w}: ${Q[c]}`); const d = await q.evaluate(() => { const r = document.querySelector('.searchdrop').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.width > 200 && document.elementFromPoint(r.left + 30, r.top + 50)?.closest('.searchdrop') !== null; }); ok(d, `${c} ${w}: list inside the page`);
    if ((['fr', 'ja', 'de'].includes(c) && [1280, 390].includes(w)) || (c === 'fr' && w === 360)) { await shot(q, `results-${c}-${w}${dark ? '-dark' : ''}`); }
    await q.keyboard.press('Escape'); await q.keyboard.press('Escape'); if (w < 1001) ok(await active(q) === 'searchbtn', `${w}: focus on the button`);
    if (['fr', 'ja', 'de'].includes(c) && [1280, 390].includes(w)) {
      await shot(q, `header-${c}-${w}${dark ? '-dark' : ''}`);
      if (w < 1001) { await q.click('.searchbtn'); await q.fill('#search', 'vlanPriority'); await q.tap('.opt >> nth=0'); } else { await q.fill('#search', 'vlanPriority'); await q.click('.opt >> nth=0'); }
      await ready(q); ok((await hit(q))?.on, `${c} ${w} landing`); await q.waitForTimeout(150); await shot(q, `landing-${c}-${w}${dark ? '-dark' : ''}`); await go(q, 'sysSummary');
    }
  }
  if (packs && w === 1280 && !dark) {
    const r0 = q.reqs.length; await choose(q, 'fr'); await q.fill('#search', 'journal'); ok(await q.locator('[aria-labelledby=search-g2] .opt').count() > 0 && q.reqs.length === r0, 'help in the results, nothing loaded for it'); await q.click('[aria-labelledby=search-g2] .opt >> nth=0'); await until(q, () => document.querySelector('.helptext')); ok(true, 'help panel'); await shot(q, 'help-open'); await q.keyboard.press('Escape');
    ok(await q.locator('.helppanel').count() === 0, 'and closed');
    await q.focus('.langsel'); await q.keyboard.press('End'); await q.waitForTimeout(150); ok(await q.getAttribute('html', 'lang') === 'zh-Hans' && await active(q) === 'langsel', 'choice by keyboard');
  }
  await q.context().close();
}
for (const [name, o] of [['reduced', { reducedMotion: 'reduce' }], ['forced', { forcedColors: 'active' }]]) { const q = await open(o); await login(q); await q.fill('#search', 'vlan'); await q.waitForTimeout(100); await shot(q, `results-${name}`); await q.click('.opt >> nth=0'); await ready(q); ok(await q.evaluate((x) => { const s = getComputedStyle(document.querySelector('.hit')); return s.outlineStyle === 'solid' && (x !== 'reduced' || s.animationName === 'none'); }, name), `${name}: highlight`); await shot(q, `landing-${name}`); await q.context().close(); }
errors.splice(0, errors.length, ...errors.filter((x) => !/status of 404/.test(x) && !(SHOTS && /inline style/.test(x))));
ok(!errors.length, `console: ${[...new Set(errors)].slice(0, 6).join('\n  ')}`);
console.log(`search: ${n - bad}/${n} checks`); await b.close(); process.exit(bad ? 1 : 0);
