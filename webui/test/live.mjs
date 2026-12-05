// Reads pages through serve.py --proxy (emulated iDRAC) or realproxy.py (a real one), and logs out, also after
// an error. USER_/PASS from the environment, ONLY: pages, SHOTS: screenshots, DUMP: what is shown, as JSON.
import { chromium } from '/node_modules/playwright/index.mjs';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const { PAGES } = await import(pathToFileURL(`${process.env.SITE}/js/pages.js`).href);
const { URL: url = 'http://127.0.0.1:8610/', SHOTS, DUMP, USER_, PASS, ONLY, REAL } = process.env;
const ids = ONLY?.split(',') || Object.keys(PAGES); const bad = ids.filter((x) => !PAGES[x]); if (bad.length) throw new Error(`no such page: ${bad}`);
const hash = (id) => `#/${PAGES[id].param ? `${id}/2` : id}`;
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' })).newPage(); p.setDefaultTimeout(320000);
const err = []; p.on('pageerror', (e) => err.push(e.stack)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) err.push(m.text()); });
p.on('request', (r) => { if (/[?&,]set=/.test(r.url())) console.log('SET!', r.url()); });
const absent = new Set(); let asked = 0, good = 0, all = 0;
p.on('response', async (r) => { const m = /data\?get=(.*)/.exec(decodeURIComponent(r.url())); if (!m || r.status() !== 200) return; const x = await r.text().catch(() => ''); for (const n of m[1].split(',')) { asked++; if (!x.includes(`<${n}>`) && !x.includes(`<${n}/>`)) absent.add(n); } });
const login = async () => { await p.fill('#user', USER_); await p.fill('#password', PASS); await p.click('[type=submit]'); await p.waitForSelector('#content h1'); };
const ready = async () => { const t = Date.now(); while (Date.now() - t < 320000) { if (await p.evaluate(() => !document.querySelector('.wait') && !document.documentElement.hasAttribute('data-busy'))) return; await p.waitForTimeout(200); } };
const dump = () => p.evaluate(() => {
  const one = (e) => (e.tagName === 'SELECT' ? e.selectedOptions[0]?.textContent : e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value);
  return { title: document.querySelector('h1').textContent, banner: document.querySelector('#banner').textContent,
    fields: [...document.querySelectorAll('#content td[data-get]')].map((e) => ({ get: e.dataset.get, label: e.closest('tr').querySelector('th')?.textContent, text: e.textContent,
      controls: [...e.querySelectorAll('input,select,textarea')].map((c) => [c.type, one(c), c.parentElement.tagName === 'LABEL' ? c.parentElement.textContent.trim() : '']) })),
    tables: [...document.querySelectorAll('#content table.grid')].map((x) => [...x.rows].map((r) => [...r.cells].map((c) => [c.textContent, ...[...c.querySelectorAll('input,select')].map(one), ...[...c.querySelectorAll('[role=img]')].map((i) => i.title)].filter((q) => q !== '')))),
    other: [...document.querySelectorAll('#content pre, #content p:not(.inst p), #content .notes, #content .lcd')].map((e) => e.textContent) };
});
try {
  await p.goto(url + hash(ids[0])); await login();
  for (const id of ids) {
    if (await p.locator('#user').count()) { if (REAL) throw new Error('logged out'); await login(); console.log('logged in again'); }
    await ready(); await p.evaluate((x) => { location.hash = x; }, hash(id)); await p.waitForTimeout(300); await ready(); await p.waitForTimeout(300); all++;
    const banner = await p.textContent('#banner').catch(() => 'login page'); if (!banner) good++; else console.log(id, banner);
    for (let i = 0; i < 130 && process.env.COLLECT && await p.locator('.collect .ring').count(); i++) { if (i % 6 === 0) console.log(await p.textContent('.collect')); await p.waitForTimeout(5000); }
    await ready();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/live-${id}.png`, fullPage: true });
    if (DUMP) writeFileSync(`${DUMP}/dom-${id}.json`, JSON.stringify(await dump(), null, 1));
    for (let i = 1; i < (PAGES[id].steps?.length || 1); i++) { await p.click('#content .buttons button.main'); if (SHOTS) await p.screenshot({ path: `${SHOTS}/live-${id}-${i}.png`, fullPage: true }); if (DUMP) writeFileSync(`${DUMP}/dom-${id}-${i}.json`, JSON.stringify(await dump(), null, 1)); }
    if (banner && REAL && !/error: 403/.test(banner)) throw new Error('stop');
    if (/out of step|in time/.test(banner || '')) { await p.reload(); await ready(); }
  }
  if (REAL) { await ready(); console.log('witness', await p.evaluate(async () => (await fetch('/test/witness', { method: 'POST' })).text())); }
} catch (e) { console.log('ERROR', e.message); process.exitCode = 1; } finally {
  try { await ready(); await p.click('header .lnk', { timeout: 10000 }); await p.waitForSelector('#user', { timeout: 60000 }); console.log('logged out'); } catch (e) { console.log('no logout by the page:', e.message.split('\n')[0]); process.exitCode = 1; }
  console.log(`${good}/${all} pages without a message; console: ${[...new Set(err)].join(' | ') || 'none'}`); console.log(`${asked} names asked, without an element of that name: ${[...absent].sort().join(' ')}`); await b.close();
}
