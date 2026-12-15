// Browser test on fixtures (login demo/demo). See docs/webui.md. Screenshots in SHOTS when given.
import { chromium } from '/node_modules/playwright/index.mjs';
import { pathToFileURL } from 'node:url';
const URL_ = process.env.URL || 'http://127.0.0.1:8610/', SHOTS = process.env.SHOTS, SITE = process.env.SITE;
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const { PAGES, TREE } = await import(pathToFileURL(`${SITE}/js/pages.js`).href);
const { FORMS } = await import(pathToFileURL(`${SITE}/js/forms.js`).href);
const b = await chromium.launch(); const errors = [];
const open = async (o = {}) => { const c = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', ...o }); const p = await c.newPage(); p.setDefaultTimeout(10000);
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/WebSocket connection to '.*:\d+\/ws' failed/.test(m.text())) errors.push(`${p.url()} ${m.text()}`); }); p.on('pageerror', (e) => errors.push(`${p.url()} ${e.stack}`)); return p; };
// waitForFunction needs eval, which the CSP forbids.
const until = async (p, f, ms = 15000) => { const t = Date.now(); while (!(await p.evaluate(f).catch(() => false))) { if (Date.now() - t > ms) throw new Error(`timeout: ${f}`); await p.waitForTimeout(30); } };
const login = async (p, u = 'demo', w = 'demo') => { await p.goto(URL_); await p.fill('#user', u); await p.fill('#password', w); await p.press('#password', 'Enter'); };
const ready = async (p) => { await until(p, () => !document.querySelector('.wait') && !document.documentElement.hasAttribute('data-busy') && document.querySelector('#content h1')); await p.waitForTimeout(120); };
const go = async (p, id) => { await p.evaluate((x) => { location.hash = x; }, `#/${id}`); await ready(p); };
const choose = async (p, c) => { await p.selectOption('.langsel', c); await ready(p); };
const post = (p, cmd) => p.evaluate(async (c) => (await fetch(`/test/${c}`, { method: 'POST' })).text(), cmd);
const shot = async (p, name, full = true) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full }); };

let p = await open(); await p.goto(URL_); await shot(p, 'login');
ok(/^[\w.:-]+ - iDRAC6 - Log ?in$/i.test(await p.title()), `login tab title: ${await p.title()}`);
ok(await until(p, () => document.activeElement.id === 'user', 5000).then(() => true, () => false), 'focus on the user name');
await login(p, 'demo', 'wrong'); await until(p, () => /Wrong/.test(document.querySelector('.msg')?.textContent)); ok(true, 'bad password'); await p.selectOption('.langsel', 'fr'); ok(!/Wrong/.test(await p.textContent('.msg')) && (await p.textContent('.msg')).length > 5, 'login message in French'); await p.selectOption('.langsel', 'en');
await login(p, 'full', 'x'); await until(p, () => /sessions/.test(document.querySelector('.msg')?.textContent)); ok(true, 'no session');
await login(p); await p.waitForSelector('#content h1'); await ready(p);
ok((await p.textContent('h1')).includes('System summary'), 'home page');
ok(await p.title() === 'demo-idrac - iDRAC6 - System summary', `tab title names the iDRAC: ${await p.title()}`);
ok((await p.textContent('#content')).includes('<failed> & more'), 'unescaped text in a value');
for (const lang of ['en', 'fr']) {
  await choose(p, lang);
  for (const [id, pg] of Object.entries(PAGES)) {
    await go(p, pg.param ? `${id}/2` : id); const steps = pg.steps?.length || 1;
    for (let i = 0; i < steps; i++) {
      ok(!(await p.textContent('#banner')), `${id} banner ${await p.textContent('#banner')}`);
      ok(await p.locator('#content section').count() > 0, `${id} has sections`);
      const live = await p.locator('#content [data-set]:not(:disabled):not([aria-disabled])').count(); ok(!!FORMS[id] || live === 0, `${id}: ${live} controls not locked`);
      ok(!/undefined|\[object|NaN/.test(await p.textContent('#content')), `${id} text`);
      const un = await p.evaluate(() => [...document.querySelectorAll('#content input:not([type=radio]), #content select, #content textarea')].filter((e) => !e.labels?.length && !e.getAttribute('aria-label')).length); ok(un === 0, `${id}: ${un} controls without a name`);
      const dup = await p.evaluate(() => { const i = [...document.querySelectorAll('[id]')].map((e) => e.id); return i.filter((x, k) => i.indexOf(x) !== k); }); ok(!dup.length, `${id} duplicate ids ${dup}`);
      if (lang === 'en' || ['sysSummary', 'network', 'sel'].includes(id)) await shot(p, `${lang}-${id}${i || ''}`);
      if (i < steps - 1) await p.click('#content .buttons button.main');
    }
  }
  if (lang === 'fr') { const miss = await p.evaluate(async () => [...(await import('/js/i18n.js')).missing]); console.log('same word in French:', miss.filter((x) => /[a-z]/i.test(x) && !/\([A-Z]{2}\)$/.test(x)).join(' | ')); }
}
await choose(p, 'en');
// navigation: tree, tabs, keyboard
await go(p, 'sysSummary'); ok(await p.locator('.tree a:not(.who):not(.classic)').count() === TREE.length, 'tree');
for (const node of TREE) { await p.click(`.tree a[href="#/${node.tabs[0].pages[0][0]}"]`); await ready(p);
  ok(await p.locator('.tree a[aria-current]').textContent() === node.label, `tree ${node.label}`);
  for (const tab of node.tabs) { await p.click(`.tabs a[href="#/${tab.pages[0][0]}"]`); await ready(p); ok(await p.locator('.tabs [aria-current]').textContent() === tab.label, `tab ${tab.label}`);
    ok(await p.locator('.subtabs a').count() === tab.pages.length, `sub tabs ${tab.label}`);
    for (const [id, l] of tab.pages) { await p.click(`.subtabs a[href="#/${id}"]`); await ready(p); ok(await p.locator('.subtabs [aria-current]').textContent() === l, `sub tab ${l}`); } } }
await p.locator('.tree a:not(.who)').first().focus(); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await ready(p);
ok((await p.textContent('h1')).includes('iDRAC information'), 'keyboard in the tree'); ok(await p.evaluate(() => document.activeElement.tagName) === 'H1', 'focus on the title');
await p.locator('.tabs a').first().focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await ready(p); ok((await p.textContent('h1')).includes('Network'), 'keyboard in the tabs');
await p.goBack(); await ready(p); ok((await p.textContent('h1')).includes('iDRAC information'), 'browser back');
await go(p, 'ssl'); await p.check('input[value=sslview]'); await p.click('text=Next'); await ready(p); ok((await p.textContent('h1')).includes('View server'), 'option page');
await go(p, 'users'); await p.click('#content a >> text="2"'); await ready(p); await p.check('input[value=useredit]'); await p.click('text=Next'); await ready(p); ok(await p.inputValue('input[maxlength="16"]') === 'demo', 'user page');
await go(p, 'sel'); await p.click('.sort >> text=Severity'); ok(await p.locator('[aria-sort=ascending]').count() === 1, 'sort'); ok(await p.evaluate(() => document.activeElement.className) === 'sort', 'sort keeps the focus');
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('text=Save as')]); ok(dl.suggestedFilename().endsWith('.csv'), 'csv');
await go(p, 'powergraph'); await p.selectOption('#period', '3'); await ready(p); ok(JSON.parse(await post(p, 'seen')).seen.some((x) => x[1].includes('powergraphdata(3)')), 'graph period'); await shot(p, 'graph');
await go(p, 'diagnostics'); await p.fill('#cmd', 'racadm ping 192.0.2.1'); await p.keyboard.press('Enter'); await until(p, () => /64 bytes/.test(document.querySelector('pre').textContent)); await p.fill('#cmd', 'ping a;b'); await p.keyboard.press('Enter'); ok(/Unknown/.test(await p.textContent('pre')), 'ping argument refused');
// free output stays over a change of language, and the new page still writes into it
await p.fill('#cmd', 'arp'); await p.keyboard.press('Enter'); await ready(p); await p.waitForTimeout(200); { const was = await p.textContent('pre'); ok(was.length > 3, `output ${was}`); await choose(p, 'fr'); ok(await p.textContent('pre') === was && (await p.textContent('h1')).includes('diagnostic'), 'output kept'); await p.click('#content >> text=Effacer').catch(() => {}); ok(await p.textContent('pre') === '', 'cleared'); await choose(p, 'en'); }
await go(p, 'remotefileshr'); await p.click('text=Read the progress'); await ready(p); ok(!(await p.textContent('#banner')), 'read button'); { const box = '[data-keep=read-remoteFileshrDisconnectStatus]', was = await p.textContent(box); ok(/DisconnectStatus/.test(was), 'read output'); await choose(p, 'fr'); ok(await p.textContent(box) === was, 'read output kept'); await p.click('#content .buttons .plain'); await ready(p); ok(/Attribut/.test(await p.textContent(box)), 'read again in French'); await choose(p, 'en'); }
await go(p, 'sysSummary'); ok(await p.getAttribute('a:has-text("Open the virtual console")', 'href') === '#/console', 'console link');
// The console page: mounted in the frame, tokens read from viewer.jnlp; no relay here, so it says the connection is lost.
await p.click('a:has-text("Open the virtual console")'); await until(p, () => !!document.querySelector('.i6c #tools'));
ok(await p.locator('.i6c #b-power').isVisible() && await p.locator('.i6c #b-media').isVisible() && await p.locator('.i6c #b-window').isVisible(), 'console tools');
await until(p, () => document.querySelector('#lcd')?.dataset.mood === 'fault'); ok(JSON.parse(await post(p, 'seen')).seen.some((x) => x[1].startsWith('/viewer.jnlp(')), 'console tokens asked');
await p.click('#b-window'); ok(await p.evaluate(() => document.documentElement.classList.contains('i6c-window') && document.querySelector('.i6c').getBoundingClientRect().top === 0), 'full window');
await p.click('#b-window'); await p.click('#b-media'); ok(await p.locator('#media input[type=file]').count() === 2, 'media panel');
// the disk image: Floppy or USB storage, Dell's floppy emulation, read again when the page comes back; a CD/DVD is a CD/DVD
const modes = () => p.evaluate(() => [...document.querySelectorAll('#media .modes button')].map((e) => `${e.textContent}=${e.getAttribute('aria-pressed')}${e.disabled ? ' off' : ''}`).join(' '));
await until(p, () => document.querySelectorAll('#media .modes button').length === 2); ok(await modes() === 'Floppy=false USB storage=true', `modes: ${await modes()}`);
ok(await p.textContent('#media [data-slot=cd] .appears') === 'Will appear to the server as: CD/DVD drive.' && await p.locator('#media [data-slot=cd] .modes').count() === 0, 'CD/DVD: no modes');
ok(await p.evaluate(() => { const d = document.querySelector('#media [data-slot=disk]'); const k = [...d.children].map((e) => e.localName + (e.className ? `.${e.className}` : '')); return k.join() === 'h3,p.hint,input,div.modes,label.ro,div.row,p.state'; }), 'file, modes, read only, attach');
await p.click('#media [data-floppy=true]'); ok(await modes() === 'Floppy=true USB storage=false', 'one pressed, the other out'); await p.click('#media [data-floppy=false]'); ok(await modes() === 'Floppy=false USB storage=true', 'and back');
await post(p, 'data-vmFloppyEmul=1'); await go(p, 'sysSummary'); await p.evaluate(() => { location.hash = '#/console'; }); await until(p, () => document.querySelector('#media [data-floppy=true]')?.getAttribute('aria-pressed') === 'true'); ok(true, 'floppy when the emulation is on');
if (!(await p.locator('#media').isVisible())) await p.click('#b-media');
// another mode, then Attach: the set of Dell's vkvmconfig.html, every field; here the iDRAC (a route) says ok but keeps the value: nothing attached
{ let sent = null; await p.route(/\/data\?set=/, (r) => { sent = decodeURIComponent(r.request().url().replace(/^.*\?set=/, '')); r.fulfill({ status: 200, contentType: 'text/xml', body: '<?xml version="1.0"?><root><status>ok</status></root>' }); });
  await p.setInputFiles('#media [data-slot=disk] input[type=file]', { name: 'test.img', mimeType: 'application/octet-stream', buffer: Buffer.alloc(1474560) });
  await p.click('#media [data-floppy=false]'); await p.click('#media [data-slot=disk] button.primary');
  await until(p, () => /could not be changed/.test(document.querySelector('#media [data-slot=disk] .state')?.textContent || ''));
  ok(sent === 'kvmEnabled:1,kvmMaxSessions:4,kvmPort:5900,kvmEncEnabled:1,localVideo:1,kvmPluginType:0,vmEncEnabled:1,vmFloppyEmul:0,vmAttachStatus:2,bootonceEnabled:0,kvmPort:5900', `the set of vkvmconfig.html: ${sent}`);
  ok(/kept the old value.*Nothing was attached/.test(await p.textContent('#media [data-slot=disk] .state')) && await modes() === 'Floppy=true USB storage=false', `said, nothing attached: ${await p.textContent('#media [data-slot=disk] .state')}`);
  await p.unroute(/\/data\?set=/); }
await post(p, 'data-vmFloppyEmul=0');
if (SHOTS) await p.screenshot({ path: `${SHOTS}/console.png` });
// the port of the console relay: beside Dell's, checked against Dell's ports, saved through the relay (none here)
{ const row = 'tr:has(.relaymsg)', msg = async () => p.textContent(`${row} .relaymsg`);
  await go(p, 'vkvmconfig'); await until(p, () => document.querySelector('tr:has(.relaymsg) input')?.value === '5901'); ok(/Remote port \(thick client\)/.test(await p.textContent('#content')), 'relay port row');
  for (const [v, re, what] of [['22', /Another service/, 'a port of Dell\'s'], ['5900', /Another service/, 'the console port'], ['x', /from 1 to 65535/, 'not a number'], ['70000', /from 1 to 65535/, 'too big']]) {
    await p.fill(`${row} input`, v); await p.click(`${row} button`); ok(re.test(await msg()), `relay port ${what}: ${await msg()}`); }
  await p.fill(`${row} input`, '5910'); await p.click(`${row} button`); await until(p, () => /did not answer/.test(document.querySelector('tr:has(.relaymsg) .relaymsg').textContent)); ok(true, 'relay port: no relay');
  await post(p, 'relay-5902-5901'); await go(p, 'vkvm'); await until(p, () => /5902/.test(document.querySelector('tr:has(.relaymsg)')?.textContent)); ok(/taken by another service/.test(await msg()), 'relay moved: said');
  await go(p, 'remotesyslog'); ok(await p.evaluate(async () => { const { FORMS } = await import('/js/forms.js'); return FORMS.remotesyslog.check.remoteSyslogPort('5902', {}, { get: () => '' }); }) === 'Another service already uses this port.', 'syslog port: the relay\'s refused');
  await choose(p, 'fr'); await go(p, 'vkvm'); await until(p, () => /5902/.test(document.querySelector('tr:has(.relaymsg)')?.textContent)); ok(/Port distant \(client WebSocket\)/.test(await p.textContent('#content')) && /pris par un autre service/.test(await msg()), 'relay row in French');
  await shot(p, 'relay-moved-fr'); await choose(p, 'en'); await post(p, 'relay-5901-5901'); }
await go(p, 'lcd'); await go(p, 'sysSummary'); await until(p, () => document.querySelector('img.shot')?.naturalWidth === 320); ok(true, 'console preview');
await go(p, 'lcd'); await p.click('a.who'); await until(p, () => location.hash === '#/sysSummary' && document.querySelector('img.shot')?.naturalWidth === 320); ok(await p.evaluate(() => location.hash) === '#/sysSummary', 'server and user block leads home, preview loaded again');
// one at a time, only reads
await p.reload(); await ready(p); ok((await p.textContent('h1')).includes('System summary'), 'session kept on reload');
const refuse = await p.evaluate(async () => { const { Api } = await import('/js/api.js'); const a = new Api(); const out = []; for (const x of [['pwState:1'], ['a&set=b'], ['a,set'], ['x[1]'], []]) { try { await a.get(x); out.push(`sent ${x}`); } catch (e) { if (e.code !== 'refused') out.push(`${x} ${e.message}`); } }
  const all = await Promise.all([a.get(['pwState']), a.get(['lcdText']), a.get(['user'])]); return { out, all: all.map((x) => x.top()[0]), keys: Object.getOwnPropertyNames(Object.getPrototypeOf(a)) }; });
ok(!refuse.out.length, `refused ${refuse.out}`); ok(refuse.all.join() === 'pwState,lcdText,user', 'queue');
// faults
for (const [f, re] of [['bad', /cannot be read/], ['500', /error: 500/]]) { await go(p, 'lcd'); await post(p, f); await p.click('[title=Refresh]'); await ready(p); ok(re.test(await p.textContent('#banner')), `${f}: ${await p.textContent('#banner')}`); if (f === 'bad') { await choose(p, 'fr'); ok(/ne peut pas|illisible/.test(await p.textContent('#banner')), `banner in French: ${await p.textContent('#banner')}`); await choose(p, 'en'); ok(re.test(await p.textContent('#banner')), 'and back'); } }
errors.splice(0, errors.length, ...errors.filter((x) => !/status of 500/.test(x)));
await go(p, 'listpef'); await go(p, 'sol'); await post(p, 'late'); await p.click('[title=Refresh]'); await ready(p); ok(/out of step/.test(await p.textContent('#banner')), 'shifted answer detected'); await shot(p, 'shifted');
const before = JSON.parse(await post(p, 'seen')).seen.length; await go(p, 'network'); await p.waitForTimeout(6500); ok(JSON.parse(await post(p, 'seen')).seen.length === before, 'nothing is sent after it'); ok(/Requests|out of step/.test(await p.textContent('#banner')), 'message stays');
await p.click('text=Logout'); await p.waitForSelector('#user'); ok(JSON.parse(await post(p, 'seen')).seen.at(-1).slice(0, 2).join() === 'GET,/data/logout', 'logout is sent');
await login(p); await ready(p); ok((await p.textContent('h1')).length > 3, 'login again');
// waiting: nothing at first, then bar and skeleton; a refresh keeps the values
const seen = (q) => p.evaluate((x) => { const e = document.querySelector(x); return !!e && getComputedStyle(e).display !== 'none' && +getComputedStyle(e).opacity > 0.4; }, q);
await go(p, 'lcd'); await post(p, 'slow-1800'); await p.evaluate(() => { location.hash = '#/network'; }); await p.waitForTimeout(120); ok(!(await seen('.skel')), 'nothing in the first 300 ms'); await p.waitForTimeout(800);
ok(await seen('.bar') && await seen('.skel'), 'bar and skeleton'); ok(await p.getAttribute('#content', 'aria-busy') === 'true', 'aria-busy'); await shot(p, 'wait-skeleton'); const tall = await p.evaluate(() => document.querySelector('#content table').offsetHeight); await ready(p);
ok(!(await seen('.bar')) && !(await p.locator('.skel').count()) && !(await p.getAttribute('#content', 'aria-busy')), 'they go away'); const real = await p.evaluate(() => document.querySelector('#content table').offsetHeight); ok(Math.abs(real - tall) < 40, `no jump: ${tall} ${real}`);
await post(p, 'slow-1800'); await p.click('[title=Refresh]'); await p.waitForTimeout(900); ok(await p.locator('#content section input').count() > 10 && !(await p.locator('.skel').count()), 'a refresh keeps the values'); ok(await seen('.refresh .ring') && !(await seen('.refresh .ic')), 'ring in the refresh button');
ok(await p.evaluate(() => Math.abs(+getComputedStyle(document.querySelector('#content > section')).opacity - 0.75) < 0.1), 'dimmed'); await shot(p, 'wait-refresh', false); await ready(p); ok(!(await seen('.refresh .ring')), 'ring gone'); ok(await p.evaluate(() => getComputedStyle(document.querySelector('#content > section')).opacity) === '1', 'not dimmed any more');
await go(p, 'lcd'); await post(p, 'slow-1500'); await p.evaluate(() => { location.hash = '#/powercontrol'; }); await p.waitForTimeout(800); await shot(p, 'wait-ring', false); ok(await p.locator('.skel .ring.big').count() === 1, 'big ring'); await ready(p);
await go(p, 'sol'); await post(p, 'slow-1500'); await p.evaluate(() => { location.hash = '#/sel'; }); await p.waitForTimeout(200); await p.evaluate(() => { location.hash = '#/serial'; }); await p.waitForTimeout(100); await p.evaluate(() => { location.hash = '#/network'; }); await ready(p);
{ const q = JSON.parse(await post(p, 'seen')).seen.slice(-2).map((x) => x[1]); ok(/eventLogEntries/.test(q[0]) && /netMode/.test(q[1]), `a page that was left asks nothing: ${q}`); }
// the inventory that the iDRAC still has to make
const inv = async () => JSON.parse(await post(p, 'seen')).seen.filter((x) => /GetInv/.test(x[1])).map((x) => x[1].split('=')[1].replace('fwVersion,', ''));
const at = async () => (await inv()).length; let from = await at();
await post(p, 'inventory-late'); await go(p, 'sysinventory'); await until(p, () => document.querySelector('.collect .ring')); ok(/Attempt 1/.test(await p.textContent('.collect')), 'attempt'); ok(await p.locator('#elapsed').count() === 1, 'elapsed time'); await shot(p, 'collecting');
ok(await p.locator('.collect button').textContent() === 'Stop', 'stop button');
await until(p, () => /CPU\.Socket/.test(document.querySelector('#content').textContent), 20000);
ok((await inv()).slice(from).join() === 'GetInv,GetInvConfig,GetInv,GetInvConfig,GetInv', `order ${(await inv()).slice(from)}`); from = await at(); await p.waitForTimeout(1500); ok(await at() === from, 'nothing after the inventory');
await post(p, 'inventory-wait'); const t0 = Date.now(); await go(p, 'lcd'); await go(p, 'sysinventory'); await until(p, () => /CPU\.Socket/.test(document.querySelector('#content').textContent), 20000); ok(Date.now() - t0 > 5000, 'flag not set: pause');
await post(p, 'inventory-never'); await go(p, 'lcd'); await go(p, 'sysinventory'); await until(p, () => document.querySelector('.collect button')); await p.waitForTimeout(700); await p.click('.collect button'); await until(p, () => /Retry/.test(document.querySelector('.collect button')?.textContent));
ok(/unavailable/.test(await p.textContent('#content')), 'stopped: unavailable'); from = await at(); await p.waitForTimeout(7000); ok(await at() === from, 'nothing after Stop');
await p.click('text=Retry'); await until(p, () => /Stop/.test(document.querySelector('.collect button')?.textContent)); await p.waitForTimeout(700); from = await at(); await go(p, 'sol'); await p.waitForTimeout(7000); ok(await at() === from, 'nothing after leaving the page');
{ await p.clock.install(); await go(p, 'sysinventory'); await p.clock.runFor(1000); for (let i = 0; i < 70; i++) { await p.clock.runFor(10000); await new Promise((r) => setTimeout(r, 40)); }
  ok(/unavailable/.test(await p.textContent('#content')) && /Retry/.test(await p.textContent('.collect')), 'given up after 10 minutes'); from = await at(); await p.clock.runFor(60000); ok(await at() === from, 'nothing after giving up'); await p.clock.resume(); }
await post(p, 'inventory'); await go(p, 'lcd');
// shapes seen on a real one
await go(p, 'vflash'); ok(/7640/.test(await p.textContent('#content')), 'card'); await post(p, 'no-card'); await p.click('[title=Refresh]'); await p.waitForTimeout(400); await ready(p); ok(/no SD card/.test(await p.textContent('.notes')) && !/Health|not a vFlash/.test(await p.textContent('#content')), 'no card: no values'); await post(p, 'inventory');
await go(p, 'fwupdate'); ok(!/leftover/.test(await p.textContent('#content')), 'version of no image'); await go(p, 'worknotes'); ok(/Memory replaced/.test(await p.textContent('#content')), 'work note');
await go(p, 'ldapsummary'); ok(!(await p.content()).includes('demo-secret') && /\*{8}/.test(await p.textContent('#content')), 'bind password hidden');
await go(p, 'ldapmgmt'); await p.locator('[data-f=xGLCertValidationEnabled]').uncheck(); await p.click('#content .buttons button.main'); ok(await p.locator('input[data-get=xGLBindPwd]').getAttribute('type') === 'password', 'bind password masked');
// secrets
for (const [id, get, value] of [['network', 'ipmiKey', null], ['lpefdest', 'snmpCommunity', null], ['services', 'snmpCommunityServices', null]]) {
  await go(p, id); const i = p.locator(`input[data-get=${get}]`); ok(await i.getAttribute('type') === 'password' && await i.getAttribute('autocomplete') === 'off' && (await i.inputValue()).length > 0, `${get} masked`);
  const eye = p.locator(`td[data-get=${get}] button`); await eye.click(); ok(await i.getAttribute('type') === 'text', `${get} shown`); await eye.click(); ok(await i.getAttribute('type') === 'password', `${get} masked again`);
}
// polling does not keep the session alive
await go(p, 'powercontrol'); await p.waitForTimeout(6000); ok(JSON.parse(await post(p, 'seen')).seen.at(-1)[2] === true, 'poll is marked automatic');
await post(p, 'expire'); await p.waitForSelector('#user'); ok(/expired/.test(await p.textContent('.msg')), 'expiry'); ok(await p.evaluate(() => sessionStorage.length) === 0, 'token forgotten');
errors.splice(0, errors.length, ...errors.filter((x) => !/status of 401/.test(x)));
// themes and phone
for (const [name, o] of [['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }], ['phone-dark', { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, colorScheme: 'dark', locale: 'fr-FR' }], ['dark', { colorScheme: 'dark' }]]) {
  const q = await open(o); await q.goto(URL_); await shot(q, `${name}-login`); await login(q); await q.waitForSelector('#content h1'); await ready(q);
  for (const [id, pg] of Object.entries(PAGES)) { await go(q, pg.param ? `${id}/2` : id); const w = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(w <= 0, `${name} ${id} wider by ${w}`);
    if (['sysSummary', 'network', 'fans', 'listpef', 'powergraph', 'sel'].includes(id)) await shot(q, `${name}-${id}`); }
  if (o.isMobile) { await q.click('.menu'); ok(await q.isVisible('.tree'), 'menu'); await shot(q, `${name}-menu`, false); await q.click('.tree a[href="#/fans"]'); await ready(q); ok(!(await q.isVisible('.tree')), 'menu closes'); }
  else { const contrast = await q.evaluate(() => getComputedStyle(document.body).backgroundColor); ok(contrast === 'rgb(15, 18, 21)', contrast);
    // the theme button: light, dark, the system's; it says what is shown and what a click does
    const tb = async () => q.evaluate(() => { const e = document.querySelector('.themebtn'); return [e.dataset.themeNow, e.getAttribute('aria-label'), e.title === e.getAttribute('aria-label'), e.querySelectorAll('svg path').length, getComputedStyle(document.body).backgroundColor].join('|'); });
    ok((await tb()).startsWith('auto|Theme: follows the system. Click to switch to light.|true|2|rgb(15, 18, 21)'), `auto: ${await tb()}`);
    await q.click('.themebtn'); ok((await tb()).startsWith('light|Theme: light. Click to switch to dark.|true|2|rgb(232, 233, 234)'), `light: ${await tb()}`); ok(await q.evaluate(() => document.activeElement.className) === 'themebtn', 'focus stays');
    await q.click('.themebtn'); ok((await tb()).startsWith('dark|Theme: dark. Click to follow the system.|true|1|rgb(15, 18, 21)'), `dark: ${await tb()}`);
    await q.reload(); await ready(q); ok((await tb()).startsWith('dark|'), 'theme remembered'); await choose(q, 'fr'); ok((await tb()).includes('Thème : sombre. Cliquer pour suivre le système.'), `French: ${await tb()}`); await choose(q, 'en');
    await q.click('.themebtn'); await q.click('.themebtn'); ok((await tb()).startsWith('light|'), 'light chosen');
    // the logo and the title lead home
    await go(q, 'network'); await q.click('.homelink .name'); await ready(q); ok(await q.evaluate(() => location.hash) === '#/sysSummary', 'title leads home');
    await go(q, 'fans'); await q.click('.homelink .mark'); await ready(q); ok(await q.evaluate(() => location.hash) === '#/sysSummary', 'logo leads home'); }
  if (name === 'phone-dark') ok((await q.textContent('h1')).includes('Ventilateurs'), 'French from the browser');
  await q.click('header .top > .lnk'); await q.waitForSelector('#user'); await q.context().close();
}
for (const [name, o] of [['wait-dark', { colorScheme: 'dark' }], ['wait-reduced', { reducedMotion: 'reduce' }], ['wait-forced', { forcedColors: 'active' }]]) {
  const q = await open(o); await login(q); await q.waitForSelector('#content h1'); await ready(q); await go(q, 'lcd'); await post(q, 'slow-1500'); await q.evaluate(() => { location.hash = '#/network'; }); await q.waitForTimeout(900); await shot(q, name, false);
  if (o.reducedMotion) ok(await q.evaluate(() => getComputedStyle(document.querySelector('.bar'), '::before').animationName) === 'fade', 'no movement'); await ready(q); await q.click('header .top > .lnk'); await q.waitForSelector('#user'); await q.context().close();
}
// privileges: reader has Login only and no line in the list of users (as a directory user): known from Dell's index.html alone.
// Controls greyed; Apply, Clear log and what Dell's tree, tabs and links leave out are left out; demo (Administrator) has everything.
{
  const q = await open(); await login(q, 'reader', 'reader'); await q.waitForSelector('#content h1'); await ready(q);
  ok(/reader, Read only/.test(await q.textContent('#tree .who')), 'reader: role Read only');
  const WHERE = { diagnostics: 'identify', fwupdate: 'rac', console: 'sysSummary', vkvm: 'sysSummary' };
  for (const [id, at] of Object.entries(WHERE)) { await go(q, at); ok(!(await q.locator(`#tree a[href="#/${id}"], nav a[href="#/${id}"], #content a[href="#/${id}"]`).count()), `reader: no link to ${id}`); }
  await go(q, 'services'); ok(!(await q.locator('[data-apply]').count()), 'reader: no Apply'); ok(await q.locator('#content [data-f]:not(:disabled)').count() === 0, 'reader: services controls greyed');
  ok(await q.locator('#content [data-f]').count() > 0, 'reader: services controls still shown');
  await go(q, 'sel'); ok(!(await q.locator('[data-act=clear]').count()) && await q.locator('#content table').count() > 0, 'reader: log shown, no Clear log (Dell leaves it out)');
  await go(q, 'users'); ok(!(await q.locator('#content a[href^="#/usermenu"]').count()), 'reader: user numbers are not links');
  await go(q, 'sysSummary'); ok(!(await q.locator('[data-act=power]').count()) && !(await q.locator('[data-act=reset]').count()), 'reader: no power or reset in quick launch');
  await shot(q, 'reader-services'); await q.click('header .top > .lnk'); await q.waitForSelector('#user'); await q.context().close();
  const d = await open(); await login(d); await d.waitForSelector('#content h1'); await ready(d);
  ok(/demo, Administrator/.test(await d.textContent('#tree .who')), 'demo: role Administrator');
  for (const [id, at] of Object.entries(WHERE)) { await go(d, at); ok(await d.locator(`#tree a[href="#/${id}"], nav a[href="#/${id}"], #content a[href="#/${id}"]`).count() > 0, `demo: a link to ${id}`); }
  await go(d, 'services'); ok(await d.locator('[data-apply]').count() === 1 && await d.locator('#content [data-f]:not(:disabled)').count() > 0, 'demo: services can be changed');
  await go(d, 'users'); ok(await d.locator('#content a[href^="#/usermenu"]').count() > 0, 'demo: user numbers are links');
  await go(d, 'sel'); ok(!(await d.locator('[data-act=clear]').isDisabled()), 'demo: clear log usable');
  await d.click('header .top > .lnk'); await d.waitForSelector('#user'); await d.context().close();
}
// Single sign-on: the iDRAC does it, then Dell's frame hands the session over (#/sso?ST1=..&ST2=..); a failure ends at
// #/sso-failed (firmware/build.py sso). Here the session is opened with a login, as the frame would have it.
{
  const f = await open(); await f.goto(`${URL_}#/sso-failed`); await until(f, () => /single sign-on failed/i.test(document.querySelector('.msg')?.textContent));
  ok(await f.locator('#user').count() === 1 && !(await f.evaluate(() => location.hash)).includes('sso'), 'SSO refused: the login page, with the reason'); await shot(f, 'sso-failed');
  const fu = await f.evaluate(async () => (await (await fetch('/data/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'user=reader&password=reader' })).text()));
  const st1 = /ST1=(\w+)/.exec(fu)[1], st2 = /ST2=(\w+)/.exec(fu)[1];
  await f.evaluate((h) => { location.hash = h; }, `#/sso?ST1=${st1}&ST2=${st2}`); await f.waitForSelector('#tree .who'); await ready(f);
  ok(/reader@LAB\.TEST, Read only/.test(await f.textContent('#tree .who')), `SSO: session taken, name and rights from Dell's pages: ${await f.textContent('#tree .who')}`);
  ok(!/ST[12]/.test(await f.evaluate(() => location.href)), 'SSO: the tokens leave the address'); await go(f, 'services'); ok(!(await f.locator('[data-apply]').count()), 'SSO: rights applied');
  await f.click('header .top > .lnk'); await f.waitForSelector('#user'); await f.context().close();
}
const end = JSON.parse(await post(p, 'seen')); ok(end.refused.length === 0, `refused by the server: ${end.refused}`); ok(!end.seen.some((x) => /[?&,]set=/.test(x[1])), `no set: ${end.seen.filter((x) => /[?&,]set=/.test(x[1])).map((x) => x[1]).join(' ')}`); ok(end.seen.every((x) => x[0] === 'POST' || /^\/(data\/logout|csvdata|viewer\.jnlp\(|index\.html$|title\.html$)/.test(x[1])), 'no GET on /data?get');
errors.splice(0, errors.length, ...errors.filter((x) => !/status of 404/.test(x))); // without packs: langpack/index.json.gz
if (SHOTS) errors.splice(0, errors.length, ...errors.filter((x) => !/inline style/.test(x))); // Playwright's screenshots inject one
ok(!errors.length, `console: ${[...new Set(errors)].slice(0, 8).join('\n  ')}`);
console.log(`${n - bad}/${n} checks, ${end.seen.length} requests seen`); await b.close(); process.exit(bad ? 1 : 0);
