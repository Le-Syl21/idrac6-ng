// Chromium on the emulated iDRAC: our pages, the console page through the relay, the media panel.
// Run in mcr.microsoft.com/playwright with --network container:EMU; the relay port 5901 must reach the guest
// (packages/test.sh's container forwards 8901; see the command in docs/console.md). OUT: screenshots.
import { chromium } from '/node_modules/playwright/index.mjs';
const OUT = process.env.OUT || '/out', U = 'https://127.0.0.1:8443';
let bad = 0; const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) bad++; };
const b = await chromium.launch({ args: ['--ignore-certificate-errors'] });
const p = await b.newPage({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
await p.goto(`${U}/`); await p.waitForURL(/\/public\/\w+\/index\.htm/, { timeout: 60000 });
ok(true, `/ leads to ${new URL(p.url()).pathname}`);
await p.fill('#user', 'root'); await p.fill('#password', 'calvin'); await p.press('#password', 'Enter');
await p.waitForSelector('.tree', { timeout: 120000 }); ok(true, 'login');
await p.click('a:has-text("Open the virtual console")');
await p.waitForSelector('.i6c #tools', { timeout: 30000 });
const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(f)) return true; await p.waitForTimeout(250); } return false; };
const settled = await until(() => ['live', 'fault'].includes(document.querySelector('#lcd')?.dataset.mood) && !/Connect/.test(document.querySelector('#lcd-state').textContent), 60000);
const state = await p.textContent('#lcd-state'), notice = await p.textContent('#notice-text');
ok(settled && !/lost|Retry/i.test(state + notice), `console page: "${state}" "${notice}"`);
await p.screenshot({ path: `${OUT}/qemu-console.png` });
await p.click('#b-media');
const img = Buffer.alloc(1474560); img[0] = 0xeb; img[24] = 18; img[26] = 2; img[510] = 0x55; img[511] = 0xaa;
await p.setInputFiles('#media [data-slot=disk] input[type=file]', { name: 'test.img', mimeType: 'application/octet-stream', buffer: img });
await p.click('#media [data-slot=disk] button.primary');
await until(() => /Attached|No free|refused|stopped/i.test(document.querySelector('#media').textContent), 40000);
const media = (await p.textContent('#media')).replace(/\s+/g, ' ');
ok(/Attached|No free virtual drive/.test(media), `media panel: ${media.slice(0, 220)}`);
await p.screenshot({ path: `${OUT}/qemu-media.png` });
if (/Attached/.test(media)) { p.once('dialog', (d) => d.accept()); await p.click('#media [data-slot=disk] .row button'); await p.click('#d-ask button[value=yes]').catch(() => {}); }
// Dell's pages: the launch code now calls our page
// Dell's pages: their frame page carries html5Console, which opens our console in a new tab with its session
const ses = await p.evaluate(() => JSON.parse(sessionStorage.getItem('session')));
const d = await b.newPage({ ignoreHTTPSErrors: true });
await d.context().addCookies(await p.context().cookies());
// as from Dell's login page: otherwise index.html hands a session with tokens over to our pages (single sign-on)
await d.goto(`${U}/index.html?ST1=${ses.st1},ST2=${ses.st2}`, { waitUntil: 'domcontentloaded', referer: `${U}/login.html` });
ok(await d.evaluate(() => typeof html5Console === 'function'), "Dell's index.html has html5Console");
const [tab] = await Promise.all([d.context().waitForEvent('page'), d.evaluate(() => html5Console(false))]);
await tab.waitForSelector('.i6c #tools', { timeout: 60000 });
ok(/#\/console$/.test(tab.url()), `Dell's launch opens our console, tokens out of the address: ${new URL(tab.url()).pathname}${new URL(tab.url()).hash}`);
await tab.screenshot({ path: `${OUT}/qemu-dell-launch.png` }); await tab.close(); await d.close();
await p.click('text=Logout'); await p.waitForSelector('#user'); ok(true, 'logout');
ok(!errors.length, `page errors: ${errors.join(' | ')}`);
await b.close(); process.exit(bad);
