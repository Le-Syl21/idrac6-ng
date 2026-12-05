// compat.mjs: what docs/compatibility.md says per browser, on an emulated iDRAC, our pages as the image serves them
// (https://127.0.0.1:8443/, the relay's 5901 forwarded by packages/fwd.py). BROWSER chromium or firefox. Env: USER_/PASS
// (local user), AD_USER/AD_PW (a directory user, optional), UP (dir with adca.pem and kt.keytab, optional: the uploads).
// One line per row: "ok|FAIL|--  row: detail" (-- = not checked here, with the reason).
import * as pw from '/node_modules/playwright/index.mjs';
import { readFileSync, existsSync } from 'node:fs';
const { BROWSER = 'chromium', USER_ = 'root', PASS = 'calvin', AD_USER, AD_PW, UP } = process.env, U = 'https://127.0.0.1:8443';
let bad = 0; const row = (c, name, detail) => { console.log(`${c === null ? '--  ' : c ? 'ok  ' : 'FAIL'} ${BROWSER} ${name}: ${detail}`); if (c === false) bad++; };
const b = await pw[BROWSER].launch(); const errors = [];
const page = async () => { const p = await (await b.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 }, acceptDownloads: true })).newPage(); p.setDefaultTimeout(60000); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const login = async (p, u, w) => {
  await p.goto(`${U}/`); await p.waitForURL(/\/public\/\w+\/index\.htm/); await p.fill('#user', u); await p.fill('#password', w); await p.press('#password', 'Enter');
  await p.locator('#tree .who').or(p.locator('.msg', { hasText: /\S/ })).first().waitFor({ timeout: 120000 });
  return (await p.locator('#tree .who').textContent({ timeout: 1000 }).catch(() => '')) || `refused: ${await p.textContent('.msg')}`;
};
const logout = async (p) => { await p.click('header .top > .lnk'); await p.waitForSelector('#user'); };
const until = async (p, f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(f).catch(() => false)) return true; await p.waitForTimeout(250); } return false; };
const go = async (p, id) => { await p.evaluate((x) => { location.hash = x; }, `#/${id}`); await p.waitForSelector('#content h1'); await p.waitForTimeout(1500); };

// login, local user and directory user
const p = await page();
const sent = []; p.on('websocket', (ws) => ws.on('framesent', (f) => sent.push(typeof f.payload === 'string' ? f.payload.slice(0, 20) : f.payload.length)));
const who = await login(p, USER_, PASS); row(/Administrator/.test(who), 'login (local user)', who.replace(/^System/, ''));
if (AD_USER) { const q = await page(); const w = await login(q, AD_USER, AD_PW); row(/Administrator|Operator|Read only|Custom/.test(w), 'login (Active Directory user)', w.replace(/^System/, '')); if (!/refused/.test(w)) await logout(q); await q.context().close(); }
else row(null, 'login (Active Directory user)', 'no AD_USER');

// console: session, picture, keyboard and mouse sent (the emulator has no video source and no host: nothing comes back)
await go(p, 'console'); await p.waitForSelector('.i6c #tools', { timeout: 30000 });
const settled = await until(p, () => ['live', 'fault'].includes(document.querySelector('#lcd')?.dataset.mood) && !/Connect/.test(document.querySelector('#lcd-state').textContent), 60000);
const state = await p.textContent('#lcd-state'), notice = await p.textContent('#notice-text');
row(settled && !/lost|Retry|refused|certificate/i.test(state + notice), 'console session (relay WebSocket)', `"${state}" "${notice.trim().slice(0, 80)}"`);
const hidden = await p.evaluate(() => document.getElementById('screen')?.hidden !== false);
const before = sent.length; if (!hidden) await p.click('#screen').catch(() => {}); await p.keyboard.press('a'); await p.mouse.move(400, 400); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(1500);
if (hidden) row(null, 'console keyboard and mouse', 'no picture in the emulator: the screen is hidden, nothing to type into (see console/test/run.sh, a recorded session)');
else row(sent.length > before ? null : false, 'console keyboard and mouse', `${sent.length - before} WebSocket messages sent for a key and a click; the emulator has no host to receive them`);

// virtual media: an ISO as CD/DVD, a disk image as floppy then as USB storage
await p.click('#b-media'); await until(p, () => !/Connecting/i.test(document.querySelector('#media').textContent), 40000);
const attach = async (slot, name, buf, mode) => {
  if (mode !== undefined) { const m = p.locator(`#media [data-slot=disk] [data-floppy="${mode}"]`); if (await m.isEnabled()) await m.click(); }
  await p.setInputFiles(`#media [data-slot=${slot}] input[type=file]`, { name, mimeType: 'application/octet-stream', buffer: buf });
  await p.click(`#media [data-slot=${slot}] button.primary`);
  await until(p, (s) => /Attached|No free|refused|stopped|failed|not/i.test(document.querySelector(`#media [data-slot=${s}] .state`)?.textContent || ''), 60000, slot);
  const st = (await p.textContent(`#media [data-slot=${slot}] .state`)).replace(/\s+/g, ' ');
  if (/Attached/.test(st)) { p.once('dialog', (d) => d.accept()); await p.click(`#media [data-slot=${slot}] .row button`); await p.click('#d-ask button[value=yes]').catch(() => {}); await p.waitForTimeout(3000); }
  return st;
};
const iso = Buffer.alloc(64 * 2048); iso.write('\x01CD001\x01', 16 * 2048, 'latin1'); iso.write('\xffCD001\x01', 17 * 2048, 'latin1');
const fat = Buffer.alloc(1474560); fat[0] = 0xeb; fat[11] = 0; fat[12] = 2; fat[13] = 1; fat[24] = 18; fat[26] = 2; fat.writeUInt16LE(2880, 19); fat[510] = 0x55; fat[511] = 0xaa;
let st = await attach('cd', 'test.iso', iso); row(/Attached/.test(st), 'virtual media: ISO as CD/DVD', st.slice(0, 120));
st = await attach('disk', 'test.img', fat, true); row(/Attached/.test(st), 'virtual media: disk image as floppy', st.slice(0, 120));
st = await attach('disk', 'test.img', fat, false); row(/Attached/.test(st), 'virtual media: disk image as USB storage', st.slice(0, 120));
row(null, 'virtual media: read-write overlay, save', 'the emulator has no host that reads or writes the drive');
await p.keyboard.press('Escape').catch(() => {});

// uploads (AD page, step 1): CA certificate and keytab, each sent alone as Dell's page does
if (UP && existsSync(`${UP}/adca.pem`) && existsSync(`${UP}/kt.keytab`)) {
  await go(p, 'admgmt');
  for (const [f, file, act, label] of [['ad.cafile', 'adca.pem', 'upca', 'certificate (AD CA)'], ['ad.keytab', 'kt.keytab', 'upkeytab', 'Kerberos keytab']]) {
    await p.setInputFiles(`#content [data-f="${f}"]`, { name: file, mimeType: 'application/octet-stream', buffer: readFileSync(`${UP}/${file}`) });
    await p.click(`[data-act=${act}]`); await p.waitForTimeout(1500); await p.waitForSelector('.outcome.ok, .outcome.err, .outcome.warn', { timeout: 120000 });
    const kind = await p.getAttribute('.outcome', 'class'), msg = (await p.textContent('.outcome')).replace(/\s+/g, ' ').trim();
    row(/ok/.test(kind), `upload: ${label}`, msg.slice(0, 100));
  }
} else row(null, 'uploads', 'no UP with adca.pem and kt.keytab');
row(null, 'firmware page', 'ours shows the versions only; an update is made on Dell\'s page (not tried: it would flash)');
row(null, 'vFlash upload/download', 'the emulated SD card is not supported by Dell\'s firmware (docs/web-forms.md)');

await logout(p);
row(!errors.length, 'no page errors', errors.join(' | ').slice(0, 200) || 'none');
await b.close(); process.exit(bad);
