// sso.mjs CCACHE PRINCIPAL BROWSER ALLOW WANT: open https://$FQDN:$PORT/ in Chromium (--auth-server-allowlist) or Firefox
// (network.negotiate-auth.trusted-uris) with Negotiate allowed for the iDRAC's domain (ALLOW=1) or not, and check where it
// ends: WANT is the role our pages show ("Administrator", "Read only") or "failed" (our login page, with the reason), or
// "dell" (Dell's own login page, which stays in Dell's pages). Every session is logged out. One line per check.
import { chromium, firefox } from '/node_modules/playwright/index.mjs';
const [cc, princ, which, allow, want] = process.argv.slice(2);
const base = `https://${process.env.FQDN}:${process.env.PORT || 8443}`, dom = process.env.FQDN.replace(/^[^.]*/, '');
const name = `${which} ${cc} ${princ}${allow === '1' ? '' : ' (not allowed)'}`;
const b = which === 'firefox'
  ? await firefox.launch({ firefoxUserPrefs: allow === '1' ? { 'network.negotiate-auth.trusted-uris': dom } : {} })
  : await chromium.launch({ args: allow === '1' ? [`--auth-server-allowlist=*${dom}`] : [] });
const p = await (await b.newContext({ ignoreHTTPSErrors: true })).newPage(); p.setDefaultTimeout(30000);
let line = '';
try {
  if (want === 'dell') {
    await p.goto(`${base}/login.html`); await p.fill('#user', process.env.DELL_USER || 'root'); await p.fill('#password', process.env.DELL_PW || 'calvin'); await p.press('#password', 'Enter');
    await p.waitForURL(/\/index\.html\?ST1=/); await p.waitForTimeout(5000);
    line = /\/index\.html\?ST1=/.test(p.url()) ? `ok   ${name}: Dell's login page stays in Dell's pages` : `FAIL ${name}: Dell's login page left for ${p.url().replace(/ST[12]=\w+/g, 'ST=..')}`;
  } else {
    // Chromium sometimes refuses an answer of the iDRAC's web server (ERR_INVALID_RESPONSE, seen 2 times in about 40 loads):
    // once more, and said
    let again = '';
    try { await p.goto(`${base}/`); } catch (e) { if (!/ERR_INVALID_RESPONSE/.test(e.message)) throw e; again = ' (load retried)'; await p.waitForTimeout(2000); await p.goto(`${base}/`); }
    // (waitForFunction needs eval, which our pages' CSP forbids)
    await p.locator('#tree .who').or(p.locator('.msg', { hasText: /\S/ })).first().waitFor({ timeout: 60000 });
    const who = (await p.locator('#tree .who').textContent({ timeout: 1000 }).catch(() => '')).trim(), msg = await p.locator('.msg').textContent({ timeout: 1000 }).catch(() => '');
    const got = who ? who.split(', ').at(-1) : /single sign-on failed/i.test(msg) ? 'failed' : `other (${msg})`;
    const user = who.replace(/^System/, '').split(', ')[0];
    line = got === want && (!who || user.toLowerCase() === princ.toLowerCase()) ? `ok   ${name}: ${who || msg}${again}` : `FAIL ${name}: wanted ${want}, got ${who || msg}${again}`;
    if (/ST[12]=/.test(p.url())) line = `FAIL ${name}: tokens left in the address`;
  }
} catch (e) { line = `FAIL ${name}: ${e.message.split('\n')[0]}`; }
// log out: Dell's session (tokens in the address) or ours (sessionStorage)
await p.evaluate(async () => {
  let st2 = (/ST2=(\w+)/.exec(location.search) || [])[1]; try { st2 = st2 || JSON.parse(sessionStorage.getItem('session')).st2; } catch { /* none */ }
  if (st2) await fetch('/data/logout', { headers: { ST2: st2 } });
}).catch(() => {});
console.log(line); await b.close();
