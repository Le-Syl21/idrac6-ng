// Chromium on the emulated iDRAC: the port of the console relay, from our pages and from Dell's.
// Run as packages/browser.mjs (mcr.microsoft.com/playwright, --network container:EMU), with the relay ports of the
// guest reachable on 127.0.0.1 (forwarders in the container). Environment:
//   STEPS  what to do, comma-separated: ours (our page refuses Dell's ports, then sets NEW), dell (Dell's pages refuse
//          their ports equal to the relay's), console (the console connects), show (the port shown, and the warning
//          when it moved), set (sets NEW without the checks first), floppy (the media panel's Floppy / USB storage
//          buttons: from floppy to USB storage and back, each time an image attached and seen by the iDRAC as that drive)
//   NEW    the port to set; OUT: screenshots.
import { chromium } from '/node_modules/playwright/index.mjs';
const OUT = process.env.OUT || '/out', U = 'https://127.0.0.1:8443', NEW = process.env.NEW || '5910';
const STEPS = (process.env.STEPS || 'show').split(',');
let bad = 0; const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) bad++; };
const b = await chromium.launch({ args: ['--ignore-certificate-errors'] });
const p = await b.newPage({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 1000 } });
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
const until = async (pg, f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await pg.evaluate(f).catch(() => false)) return true; await pg.waitForTimeout(250); } return false; };
const state = async () => { try { return JSON.parse(await (await p.request.get(`${U}/public/relay.json?${Date.now()}`)).text()); } catch { return null; } };
await p.goto(`${U}/`); await p.waitForURL(/\/public\/\w+\/index\.htm/, { timeout: 60000 });
await p.fill('#user', 'root'); await p.fill('#password', 'calvin'); await p.press('#password', 'Enter');
await p.waitForSelector('.tree', { timeout: 120000 });
// always logged out at the end, also after a failure: the web server has five sessions
const logout = async () => { await p.evaluate(async () => { const s = JSON.parse(sessionStorage.getItem('session') || 'null'); if (s) await fetch('/data/logout', { headers: { ST2: s.st2 } }); }).catch(() => {}); };
process.on('uncaughtException', async (e) => { console.log(`FAIL ${e.message.split('\n')[0]}`); await logout(); await b.close(); process.exit(1); });
process.on('unhandledRejection', async (e) => { console.log(`FAIL ${String(e?.message || e).split('\n')[0]}`); await logout(); await b.close(); process.exit(1); });
const first = await state(); console.log(`relay.json: ${JSON.stringify(first)}`);
const ready = async () => { await until(p, () => !document.querySelector('.wait') && !document.documentElement.hasAttribute('data-busy') && document.querySelector('#content h1'), 60000); await p.waitForTimeout(300); };
const go = async (id) => { await p.evaluate((x) => { location.hash = x; }, `#/${id}`); await ready(); };
const row = 'tr:has(.relaymsg)', msg = async () => (await p.textContent(`${row} .relaymsg`)).trim();
const save = async (v) => { await p.fill(`${row} input`, String(v)); await p.click(`${row} button`); };

if (STEPS.includes('ours') || STEPS.includes('set')) {
  await go('vkvmconfig'); await until(p, () => /^\d+$/.test(document.querySelector('tr:has(.relaymsg) input')?.value || ''), 20000);
  ok(await p.inputValue(`${row} input`) === String(first.configured), `our page shows the setting ${first.configured}`);
  if (STEPS.includes('ours')) {
    for (const [v, what] of [['22', 'SSH'], ['23', 'Telnet'], ['80', 'HTTP'], ['443', 'HTTPS'], ['5900', 'console'], ['514', 'remote syslog']]) {
      await save(v); ok(/Another service already uses this port/.test(await msg()), `our page refuses the ${what} port ${v}: ${await msg()}`);
    }
    const before = await state(); ok(before.configured === first.configured, 'nothing was sent');
  }
  await p.evaluate(() => document.querySelector('tr:has(.relaymsg) .relaymsg').replaceChildren());
  await save(NEW); await until(p, () => { const m = document.querySelector('tr:has(.relaymsg) .relaymsg'); return !!m.textContent.trim() && !m.querySelector('.ring'); }, 40000);
  const after = await state();
  ok(after.port === +NEW && after.configured === +NEW && /Saved: the console uses port/.test(await msg()), `set to ${NEW}: "${await msg()}" ${JSON.stringify(after)}`);
  await p.screenshot({ path: `${OUT}/relay-set-${NEW}.png`, fullPage: true });
}

if (STEPS.includes('show')) {
  const s = await state(); await go('vkvm'); await until(p, () => /\d/.test(document.querySelector('tr:has(.relaymsg) .relaynow')?.textContent || ''), 20000);
  const shown = (await p.textContent(`${row} .relaynow`)).trim(), m = await msg();
  ok(shown === String(s.port) && (s.port === s.configured ? m === '' : new RegExp(`Port ${s.configured} is taken by another service: the console uses port ${s.port}`).test(m)),
    `summary page: port ${shown}, "${m}" (relay.json ${JSON.stringify(s)})`);
  await go('vkvmconfig'); await until(p, () => /^\d+$/.test(document.querySelector('tr:has(.relaymsg) input')?.value || ''), 20000);
  ok(s.port === s.configured || /taken by another service/.test(await msg()), `configuration page warns: "${await msg()}"`);
  await p.screenshot({ path: `${OUT}/relay-show-${s.port}-${s.configured}.png`, fullPage: true });
}

if (STEPS.includes('console')) {
  const s = await state();
  await go('console'); await p.waitForSelector('.i6c #tools', { timeout: 30000 });
  const settled = await until(p, () => ['live', 'fault'].includes(document.querySelector('#lcd')?.dataset.mood) && !/Connect/.test(document.querySelector('#lcd-state').textContent), 60000);
  const st = await p.textContent('#lcd-state'), notice = await p.textContent('#notice-text');
  ok(settled && !/lost|Retry/i.test(st + notice), `console through port ${s.port}: "${st}" "${notice}"`);
  await p.screenshot({ path: `${OUT}/relay-console-${s.port}.png` });
  await go('vkvm');
}

if (STEPS.includes('floppy')) {
  // Starts in floppy mode (relaytest.sh sets it with RACADM). Each way: the other button, Attach, the iDRAC's drive list
  // shows that drive in use, the setting read again; then Detach.
  await go('console'); await p.waitForSelector('.i6c #tools', { timeout: 30000 });
  if (!(await p.locator('#media').isVisible())) await p.click('#b-media');
  await until(p, () => document.querySelectorAll('#media .modes button').length === 2, 20000);
  const modes = () => p.evaluate(() => [...document.querySelectorAll('#media .modes button')].map((e) => `${e.dataset.floppy}=${e.getAttribute('aria-pressed')}${e.disabled ? ' off' : ''}`).join(' '));
  const drives = () => p.evaluate(() => [...document.querySelectorAll('#media > p.hint')].map((e) => e.textContent).find((x) => /CD\/DVD:/.test(x)) || '');
  const stateText = () => p.textContent('#media [data-slot=disk] .state');
  ok(await modes() === 'true=true false=false', `floppy mode shown: ${await modes()}`);
  await p.setInputFiles('#media [data-slot=disk] input[type=file]', { name: 'floppy-test.img', mimeType: 'application/octet-stream', buffer: Buffer.alloc(1474560) });
  for (const [on, name, type] of [[true, 'floppy (as set)', 'Floppy'], [false, 'USB storage', 'USB'], [true, 'floppy', 'Floppy']]) {
    await p.click(`#media [data-floppy=${on}]`); await p.click('#media [data-slot=disk] button.primary');
    const attached = await until(p, () => /Attached|could not|does not offer|No free/.test(document.querySelector('#media [data-slot=disk] .state')?.textContent || '') || /fail|lost/i.test(document.querySelector('#media .mstatus')?.textContent || ''), 90000);
    const st = await stateText(); await until(p, () => /in use/i.test([...document.querySelectorAll('#media > p.hint')].map((e) => e.textContent).join()), 15000);
    ok(attached && /Attached/.test(st) && new RegExp(`${type}: in use`, 'i').test(await drives()) && await modes() === `true=${on} off false=${!on} off`, `${name}: "${st}", drives "${await drives()}", buttons ${await modes()}, session "${await p.evaluate(() => document.querySelector('#media .mstatus')?.textContent || '')}"`);
    await p.screenshot({ path: `${OUT}/media-${type}.png` });
    await p.click('#media [data-slot=disk] .row button'); await p.click('#d-ask #ask-yes');
    await until(p, () => !document.querySelector('#media [data-slot=disk] .modes button').disabled, 20000);
    ok(await modes() === `true=${on} false=${!on}`, `${name}: detached, the buttons again: ${await modes()}`);
  }
  await go('vkvm');
}

if (STEPS.includes('dell')) {
  // Dell's pages in their frames, with the session of ours; each page: a port of Dell's set to the relay's, Apply.
  const s = await state(), port = String(s.port);
  const ses = await p.evaluate(() => JSON.parse(sessionStorage.getItem('session')));
  const d = await b.newPage({ ignoreHTTPSErrors: true });
  await d.context().addCookies(await p.context().cookies());
  const sets = []; d.on('request', (r) => { if (/[?&]set=/.test(r.url())) sets.push(r.url()); });
  // Dell's pages replace alert() by a box of their own (functions.js createCustomAlert)
  const submit = async (f) => {
    await f.evaluate(() => document.getElementById('modalContainer')?.remove()); await f.evaluate(() => formSubmit()); await d.waitForTimeout(2500);
    const m = await f.evaluate(() => document.querySelector('#modalContainer #alertBox')?.textContent || ''); await f.evaluate(() => document.getElementById('modalContainer')?.remove());
    return m.replace(/\s+/g, ' ').trim();
  };
  let asked = 0; d.on('request', (r) => { if (r.url().includes('/public/relay.json')) asked++; });
  await d.goto(`${U}/index.html?ST1=${ses.st1},ST2=${ses.st2}`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 120 && !/sysSummaryData/.test(d.frame({ name: 'da' })?.url() || ''); i++) await d.waitForTimeout(500);
  await d.waitForTimeout(4000);
  for (const [page, field, other] of [['services.html', '#sshPort', '#telnetPort'], ['services.html', '#webHTTPSPort', null], ['vkvmconfig.html', '#kvmPort', null], ['remoteSyslog.html', '#remoteSyslogPort', null]]) {
    const f = d.frame({ name: 'da' }), a0 = asked;
    await f.goto(`${U}/${page}`); await d.waitForTimeout(5000);
    if (!(await f.locator(field).count())) { ok(false, `${page}: no ${field}`); continue; }
    const n0 = sets.length;
    await f.evaluate((x) => { const e = document.querySelector(x); e.disabled = false; }, field);
    await f.fill(field, port); const m = await submit(f);
    ok(/unique|port/i.test(m) && sets.length === n0 && asked > a0, `${page} ${field} = ${port} (relay's) refused by Dell's page: "${m || 'no alert'}", nothing sent`);
    if (other) { // the same message for a clash of two of Dell's ports, as a reference
      await f.goto(`${U}/${page}`); await d.waitForTimeout(5000); const n1 = sets.length;
      await f.fill(field, await f.inputValue(other)); const r = await submit(f);
      ok(r === m && sets.length === n1, `reference: ${field} = ${other} (a clash of Dell's own) refused with the same text: "${r}"`);
    }
  }
  ok(asked > 0, `Dell's pages read /public/relay.json (${asked} times)`);
  await d.screenshot({ path: `${OUT}/relay-dell.png` }); await d.close();
}

if (STEPS.includes('dellnone')) {
  // the relay stopped (no /public/relay.json): Dell's pages check their own ports only, and still work
  const r = await p.request.get(`${U}/public/relay.json`); ok(r.status() !== 200, `relay.json not served: ${r.status()}`);
  const ses = await p.evaluate(() => JSON.parse(sessionStorage.getItem('session')));
  const d = await b.newPage({ ignoreHTTPSErrors: true }); await d.context().addCookies(await p.context().cookies());
  const perr = []; d.on('pageerror', (e) => perr.push(e.message));
  await d.goto(`${U}/index.html?ST1=${ses.st1},ST2=${ses.st2}`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 120 && !/sysSummaryData/.test(d.frame({ name: 'da' })?.url() || ''); i++) await d.waitForTimeout(500);
  await d.waitForTimeout(4000); // the frames go on loading after the summary
  const f = d.frame({ name: 'da' }); await f.goto(`${U}/vkvmconfig.html`); await d.waitForTimeout(3000); const there = await f.waitForSelector('#kvmPort', { state: 'attached', timeout: 60000 }).then(() => true, () => false); await d.waitForTimeout(2000);
  if (!there) { await d.screenshot({ path: `${OUT}/relay-dellnone.png` }); ok(false, `vkvmconfig.html: no #kvmPort; frames ${d.frames().map((x) => x.name() + '=' + x.url()).join(' ')}; text "${(await f.evaluate(() => document.body?.innerText || '').catch((e) => e.message)).slice(0, 200)}" ${perr.join(' ')}`); }
  await f.evaluate(() => { document.getElementById('kvmPort').disabled = false; });
  await f.fill('#kvmPort', '5910'); const v = await f.evaluate(() => validate()); await f.evaluate(() => document.getElementById('modalContainer')?.remove());
  const arr = await f.evaluate(() => JSON.stringify(gl_port_array));
  ok(v === true && !perr.length, `vkvmconfig.html validates kvmPort 5910 (nothing sent): ${arr} ${perr.join(' ')}`);
  await d.close();
}

await p.click('text=Logout'); await p.waitForSelector('#user').catch(logout);
ok(!errors.length, `page errors: ${errors.join(' | ')}`);
await b.close(); process.exit(bad);
