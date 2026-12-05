// The writes of the pages against an emulated iDRAC (qemu.sh): each step sets something from our page, reads it back
// from our page, and puts the old value back. What the guest says (racadm) is checked by the caller between runs.
import { chromium } from '/node_modules/playwright/index.mjs';
const { URL: url = 'http://127.0.0.1:8610/', SHOTS, USER_ = 'root', PASS = 'calvin', STEPS, UP } = process.env;
let bad = 0, n = 0; const ok = (c, m) => { n++; console.log(c ? 'ok  ' : 'FAIL', m); if (!c) bad++; };
const eq = (a, b, m) => ok(a === b, `${m}: ${JSON.stringify(a)}${a === b ? '' : ` is not ${JSON.stringify(b)}`}`);
const b = await chromium.launch(); const errors = [];
const sent = []; // what the page sent: sets, and the body of /chuser
const open = async (user = USER_, pass = PASS) => {
  const c = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' }); const p = await c.newPage(); p.setDefaultTimeout(60000);
  p.on('pageerror', (e) => errors.push(e.stack)); p.on('console', (m) => { if (m.type() === 'error' && !/status of (401|404)/.test(m.text())) errors.push(m.text()); });
  p.on('request', (r) => { const u = decodeURI(r.url()); if (u.includes('/data?set=') || u.includes('/bindata?set=')) sent.push(u.slice(u.indexOf('set=') + 4)); if (u.endsWith('/chuser')) sent.push(`chuser ${r.postData()}`); });
  await p.goto(url); await p.fill('#user', user); await p.fill('#password', pass); await p.press('#password', 'Enter'); await p.waitForSelector('#content h1, .login .msg:not(:empty)'); await ready(p); return p;
};
const ready = async (p) => { const t = Date.now(); while (Date.now() - t < 320000) { if (await p.evaluate(() => !document.querySelector('.wait') && !document.documentElement.hasAttribute('data-busy')).catch(() => false)) break; await p.waitForTimeout(200); } await p.waitForTimeout(200); };
const go = async (p, id) => { await p.evaluate((x) => { location.hash = x; }, `#/${id}`); await p.waitForTimeout(300); await ready(p); };
const f = (p, k) => p.locator(`#content [data-f="${k}"]`);
const apply = (p) => p.locator('[data-apply]');
const outcome = async (p) => { await p.waitForSelector('.outcome.ok, .outcome.err, .outcome.warn', { timeout: 320000 }); await ready(p); const kind = await p.getAttribute('.outcome', 'class'); return `${kind.replace('outcome ', '')}: ${await p.textContent('.outcome')}`; };
const yes = async (p) => { await p.waitForSelector('dialog[open]'); const q = await p.textContent('dialog p'); await p.click('[data-yes]'); return q; };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/qemu-${name}.png`, fullPage: true }); };
const last = () => sent.at(-1);
const hashIs = async (p, h) => { for (let i = 0; i < 600; i++) { if (await p.evaluate(() => location.hash) === h) return ready(p); await p.waitForTimeout(100); } throw new Error(`not on ${h}`); };
const text = (p) => p.textContent('#content');

const STEP = {
  async logs(p) {
    for (const [id, q] of [['sel', 'clearSEL:1'], ['raclog', 'clearRACLog:1']]) {
      await go(p, id); const before = await p.locator('#content table.grid tbody tr').count();
      await p.click('[data-act=clear]'); console.log('  asked:', await yes(p)); const o = await outcome(p); ok(o.startsWith('ok'), `${id}: ${o}`); eq(last(), q, `${id}: request`);
      const after = await p.locator('#content table.grid tbody tr').count(); ok(after <= Math.max(before, 2), `${id}: ${before} lines, then ${after}`); await shot(p, id);
    }
  },
  async crash(p) { await go(p, 'lastcrash'); await p.click('[data-act=clear]'); await yes(p); const o = await outcome(p); ok(o.startsWith('ok'), `last crash: ${o}`); eq(last(), 'clearASR:0', 'last crash: request'); },
  async meter(p) {
    await go(p, 'powermonitor');
    for (const arg of ['1', '2']) { await p.click(`[data-act=reset][data-arg="${arg}"]`); await yes(p); const o = await outcome(p); ok(o.startsWith('ok'), `reset ${arg}: ${o}`); eq(last(), `resetEntity:${arg}`, `reset ${arg}: request`); }
  },
  async worknotes(p) {
    await go(p, 'worknotes'); const note = `qemu ${Date.now() % 100000} (a,b): c=d?`;
    await f(p, 'PutWorkNotes').fill(` ${note} `); await apply(p).click(); const o = await outcome(p); ok(o.startsWith('ok'), `work note: ${o}`); console.log('  sent:', last());
    ok((await text(p)).includes(note), 'work note read back in the list'); await shot(p, 'worknotes');
  },
  async smartcard(p) {
    await go(p, 'smartcard'); const was = await f(p, 'scEnabled').inputValue(); eq(was, '0', 'smart card off before');
    await f(p, 'scEnabled').selectOption('2'); await apply(p).click(); console.log('  asked:', await yes(p)); let o = await outcome(p); ok(o.startsWith('ok'), `smart card on: ${o}`);
    eq(last(), 'scEnabled:2,scCRLCheck:0,ipmiLAN:0,racSerialEnabled:0', 'smart card: request'); eq(await f(p, 'scEnabled').inputValue(), '2', 'smart card: read back');
    await go(p, 'services'); ok(await f(p, 'sshEnabled').isDisabled(), 'services: SSH greyed while the smart card is on');
    await go(p, 'smartcard'); await f(p, 'scCRLCheck').check(); await f(p, 'scEnabled').selectOption('0'); await apply(p).click(); o = await outcome(p); ok(o.startsWith('ok'), `smart card off: ${o}`);
    eq(last(), 'scEnabled:0,scCRLCheck:1', 'smart card off: request'); ok(await f(p, 'scCRLCheck').isChecked(), 'CRL check read back');
    await f(p, 'scCRLCheck').uncheck(); await apply(p).click(); o = await outcome(p); ok(o.startsWith('ok') && !(await f(p, 'scCRLCheck').isChecked()), `CRL check back: ${o}`);
  },
  async dirservice(p) {
    await go(p, 'dirservice'); console.log('  before:', await f(p, 'dir.ad').isChecked(), await f(p, 'dir.ldap').isChecked());
    await f(p, 'dir.ad').check(); await apply(p).click(); await hashIs(p, '#/adsummary'); eq(last(), 'LDAPEnableMode:2', 'Active Directory: request, then its summary');
    await go(p, 'dirservice'); ok(await f(p, 'dir.ad').isChecked(), 'AD read back'); await f(p, 'dir.ldap').check(); ok(!(await f(p, 'dir.ad').isChecked()), 'one or the other');
    await apply(p).click(); await hashIs(p, '#/ldapsummary'); eq(last(), 'LDAPEnableMode:3', 'LDAP: request');
    await go(p, 'dirservice'); ok(await f(p, 'dir.ldap').isChecked(), 'LDAP read back'); await f(p, 'dir.ldap').uncheck(); await apply(p).click(); const o = await outcome(p); ok(o.startsWith('ok'), `none: ${o}`); eq(last(), 'LDAPEnableMode:1', 'none: request');
  },
  async user(p) {
    await go(p, 'useredit/5'); eq(await f(p, 'u.name').inputValue(), '', 'user 5 is free'); ok(await f(p, 'u.chpw').isDisabled(), 'new user: the password is asked');
    await f(p, 'u.enabled').check(); await f(p, 'u.name').fill('qa5'); await f(p, 'u.role').selectOption('499'); await f(p, 'u.lan').selectOption('2'); await f(p, 'u.pw').fill('Qa p:ss(1)'); await f(p, 'u.pw2').fill('Qa p:ss(1)');
    await apply(p).click(); let o = await outcome(p); ok(o.startsWith('ok'), `user 5: ${o}`); eq(last(), 'chuser user=(5,1,qa5,499,Qa@020p@03ass@0281@029,2,15,0)', 'user 5: body');
    eq(await f(p, 'u.name').inputValue(), 'qa5', 'name read back'); eq(await f(p, 'u.role').inputValue(), '499', 'role read back'); eq(await f(p, 'u.lan').inputValue(), '2', 'LAN privilege read back');
    const q = await open('qa5', 'Qa p:ss(1)'); ok(await q.locator('#content h1').count() === 1, 'qa5 logs in with the password that was set'); await q.click('header .top > .lnk').catch(() => {}); await q.context().close();
    await f(p, 'u.chpw').check(); await f(p, 'u.pw').fill('x\\y'); await f(p, 'u.pw2').fill('x\\y'); await f(p, 'u.p3').check(); await apply(p).click(); o = await outcome(p); ok(o.startsWith('ok'), `user 5 again: ${o}`);
    eq(last(), 'chuser user=(5,1,qa5,507,x\\\\y,2,15,0)', 'backslash doubled, custom privileges'); eq(await f(p, 'u.role').inputValue(), '', 'custom role read back');
    const r = await open('qa5', 'x\\y'); ok(await r.locator('#content h1').count() === 1, 'password with a backslash'); await r.click('header .top > .lnk').catch(() => {}); await r.context().close();
    await f(p, 'u.enabled').uncheck(); await f(p, 'u.name').fill('ignored'); await apply(p).click(); o = await outcome(p); ok(o.startsWith('ok'), `disabled: ${o}`); eq(last(), 'chuser user=(5,0,qa5,507,,2,15,0)', 'disabled: the old name is sent');
  },
  async sessions(p) {
    const q = await open(); await go(p, 'sessions'); const ids = await p.locator('[data-act=kill]').evaluateAll((l) => l.map((e) => +e.dataset.arg)); console.log('  killable:', ids.join());
    const other = Math.max(...ids); await p.click(`[data-act=kill][data-arg="${other}"]`); await yes(p); const o = await outcome(p); ok(o.startsWith('ok'), `kill: ${o}`); eq(last(), `killSession(${other})`, 'kill: request');
    ok(!(await p.locator(`[data-act=kill][data-arg="${other}"]`).count()), 'session gone from the list');
    await go(q, 'sysinfo'); await q.waitForSelector('#user', { timeout: 60000 }).then(() => ok(true, 'the other session is logged out'), () => ok(false, 'the other session still works')); await q.context().close();
  },
  async alerts(p) {
    await go(p, 'lpefdest'); await f(p, 'snmpTrapDest1Ena').check(); await f(p, 'snmpTrapIP1').fill('192.0.2.99'); await apply(p).click(); let o = await outcome(p); ok(o.startsWith('ok'), `trap destination: ${o}`);
    await p.click('[data-act=test][data-arg="1"]'); o = await outcome(p); ok(o.startsWith('ok'), `test trap: ${o}`); eq(last(), 'sendSNMPtrap(1)', 'test trap: request');
    const k = sent.length; await p.click('[data-act=test][data-arg="5"]'); o = await outcome(p); ok(o.startsWith('err') && sent.length === k, `IPv6 destination off, not sent: ${o}`);
    await f(p, 'snmpTrapDest1Ena').uncheck(); await f(p, 'snmpTrapIP1').fill('0.0.0.0'); await apply(p).click(); o = await outcome(p); ok(o.startsWith('ok'), `trap destination back: ${o}`);
    await go(p, 'lpefemail'); await f(p, 'pm_str_email_alert1_destination').fill('qa@example.com'); await f(p, 'pm_str_email_alert1_body').fill('test, (1)');
    await p.click('[data-act=test][data-arg="1"]'); o = await outcome(p); console.log('  test e-mail:', o); eq(last(), 'sendmail(qa%40example.com,test\\%2C \\(1\\),iDRAC Test Email Message)', 'test e-mail: request (as decodeURI shows it)');
    await f(p, 'pm_str_email_alert1_destination').fill(''); await f(p, 'pm_str_email_alert1_body').fill('');
  },
  async power(p) {
    await go(p, 'powercontrol'); const on = await p.evaluate(() => document.querySelector('#content').textContent.includes('ON'));
    const radios = await p.locator('#content [data-f=pwState]').evaluateAll((l) => l.map((e) => e.value)); console.log('  offered:', radios.join(), 'on:', on);
    await apply(p).click(); console.log('  asked:', await yes(p)); const o = await outcome(p); ok(o.startsWith('ok'), `power: ${o}`); console.log('  sent:', last());
    await p.waitForTimeout(8000); await go(p, 'powercontrol'); console.log('  now offered:', (await p.locator('#content [data-f=pwState]').evaluateAll((l) => l.map((e) => e.value))).join());
    await go(p, 'sysSummary'); const pw = await p.locator('[data-act=power]').isEnabled(); ok(pw, 'quick launch on/off usable'); ok(await p.locator('[data-act=reset]').isEnabled(), 'quick launch reset usable');
  },
  // The directory tests: the emulator has no directory, every test is "Not Run" and the log says why.
  async diag(p) {
    for (const [id, user, pw] of [['adtest', 'dom\\qa', 'p@ss(1)'], ['ldaptest', 'qa user', 'p w(1)']]) {
      await go(p, id); await f(p, 'dt.user').fill(user); await f(p, 'dt.pw').fill(pw); await p.click('[data-act=test]'); const o = await outcome(p); ok(o.startsWith('ok'), `${id}: ${o}`); console.log('  sent:', last());
      const x = await text(p); ok(/Ping directory server\s*Not run/.test(x), `${id}: results`); ok(/Directory Services are disabled/.test(await p.textContent('pre.testlog')), `${id}: log`);
      const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), p.click('[data-act=save]')]);
      const body = await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8'); ok(/Test Results/.test(body) && /Ping Directory Server\s+Not Run/.test(body), `${id}: report saved, ${body.length} bytes`); await shot(p, id);
    }
  },
  // Uploads (files from $UP): user certificate and CA of user 2, SSH keys (removed again), server certificate (refused: it
  // does not answer the iDRAC's signing request), LDAP CA certificate.
  async uploads(p) {
    const up = (n) => `${UP}/${n}`;
    for (const [id, file, view, want] of [['usercert/2', 'user.pem', 'usercertview/2', 'qa user'], ['userca/2', 'ca.pem', 'usercaview/2', 'QA test CA']]) {
      await go(p, id); await f(p, 'up.file').setInputFiles(up(file)); await apply(p).click(); const o = await outcome(p); ok(o.startsWith('ok'), `${id}: ${o}`);
      await go(p, view); ok((await text(p)).includes(want), `${view} shows ${want}`); await shot(p, view.replace('/', '-'));
    }
    await go(p, 'sshupload/2'); await f(p, 'sk.file1').setInputFiles(up('k.pub')); await f(p, 'sk.mode2').nth(1).check();
    const key = (await import('node:fs')).readFileSync(up('k.pub'), 'utf8').trim(); await f(p, 'sk.text2').fill(key); await apply(p).click(); let o = await outcome(p); ok(o.startsWith('ok'), `ssh keys: ${o}`);
    await go(p, 'sshview/2'); const x = await text(p); ok((x.match(/qa@test/g) || []).length >= 2, 'ssh keys 1 and 2 shown'); await shot(p, 'sshview');
    await f(p, 'rmv.1').check(); await f(p, 'rmv.2').check(); await apply(p).click(); await yes(p); o = await outcome(p); ok(o.startsWith('ok'), `ssh keys removed: ${o}`); console.log('  sent:', last());
    ok(!(await text(p)).includes('qa@test'), 'no key left');
    await go(p, 'sslupload'); await f(p, 'up.file').setInputFiles(up('user.pem')); await apply(p).click(); o = await outcome(p); console.log('  server certificate:', o); ok(o.startsWith('err'), 'server certificate that answers no request: refused');
    await go(p, 'ldapmgmt'); await f(p, 'gl.cafile').setInputFiles(up('ca.pem')); await p.click('[data-act=upca]'); o = await outcome(p); ok(o.startsWith('ok'), `LDAP CA: ${o}`); ok((await text(p)).includes('QA test CA'), 'LDAP CA shown in step 1');
  },
  // A server certificate that answers the last signing request ($UP/srv.pem, signed by the test CA); the caller puts the
  // iDRAC's own certificate back (racadm sslresetcfg).
  async sslok(p) {
    await go(p, 'sslupload'); await f(p, 'up.file').setInputFiles(`${UP}/srv.pem`); await apply(p).click(); const o = await outcome(p); ok(o.startsWith('ok'), `server certificate: ${o}`); console.log('  then:', last());
    // The web server restarts with the new certificate.
    let x = ''; for (let i = 0; i < 24 && !x.includes('QA test CA'); i++) { await p.waitForTimeout(10000); if (await p.locator('#user').count()) { await p.fill('#user', USER_); await p.fill('#password', PASS); await p.press('#password', 'Enter'); await p.waitForTimeout(3000); } await go(p, 'sslview').catch(() => {}); x = await text(p).catch(() => ''); }
    ok(x.includes('QA test CA'), 'the new certificate is shown, issued by the test CA'); await shot(p, 'sslview');
  },
  // A certificate signing request: the file that the iDRAC makes, saved by the browser.
  async csr(p) {
    await go(p, 'csr'); for (const [k, v] of [['commonName', 'idrac lab'], ['orgName', 'Example'], ['orgUnit', 'Lab'], ['locality', 'Paris'], ['stateName', 'IDF'], ['email', 'a@b.example']]) await f(p, k).fill(v);
    await f(p, 'countryCode').selectOption('FR');
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), p.click('[data-act=generate]')]); const o = await outcome(p); ok(o.startsWith('ok'), `csr: ${o}`);
    const body = await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8'); ok(/^-----BEGIN CERTIFICATE REQUEST-----\n[A-Za-z0-9+/=\n]+-----END CERTIFICATE REQUEST-----\s*$/.test(body), `csr: a request, ${body.length} bytes`); console.log('  sent:', last());
  },
  // The generic LDAP wizard; the caller puts the old values back (empty ones, that the wizard's checks refuse).
  // The iDRAC drops the space after a comma in the server list.
  async ldap(p) {
    const next = () => p.click('#content .buttons button.main');
    await go(p, 'ldapmgmt'); await f(p, 'xGLCertValidationEnabled').uncheck(); await next();
    await f(p, 'gl.on').check(); await f(p, 'xGLServer').fill('ldap1.example.test, ldap2.example.test'); await f(p, 'xGLServerPort').fill('0x27d'); await f(p, 'xGLBindDN').fill('cn=bind,dc=example,dc=test');
    await f(p, 'xGLBindPwd').fill('p w,(d)'); await f(p, 'xGLBaseDN').fill('dc=example,dc=test'); await f(p, 'xGLUserLogin').fill(' uid '); await f(p, 'xGLGroupMem').fill('member'); await f(p, 'xGLSearchFilter').fill('(objectclass=*)'); await next();
    await next(); await f(p, 'xGLGroup1Name').fill('cn=admins,dc=example,dc=test'); await f(p, 'xGLGroup1Priv.role').selectOption('511'); await next();
    await f(p, 'xGLGroup2Name').fill('cn=ops,dc=example,dc=test'); await f(p, 'xGLGroup2Priv.b0').check(); await f(p, 'xGLGroup2Priv.b5').check(); for (let i = 0; i < 3; i++) await next();
    const k = sent.length; await apply(p).click(); await hashIs(p, '#/ldapsummary'); console.log('  sent:', sent.slice(k).join('\n        '));
    const x = await text(p); for (const want of ['ldap1.example.test,ldap2.example.test', '637', 'cn=bind,dc=example,dc=test', 'dc=example,dc=test', 'uid', 'member', '(objectclass=*)', 'cn=admins,dc=example,dc=test', 'cn=ops,dc=example,dc=test']) ok(x.includes(want), `summary shows ${want}`);
    ok(/Enabled|Yes/.test(x), 'generic LDAP enabled'); await shot(p, 'ldapsummary');
  },
  // Active Directory wizard ($UP has idrac.keytab and bad.keytab): keytab upload, then the extended schema, then the standard
  // schema with a role group; each read back on the summary. The caller restores the settings.
  async ad(p) {
    const next = () => p.click('#content .buttons button.main');
    await go(p, 'admgmt'); await f(p, 'ad.keytab').setInputFiles(`${UP}/bad.keytab`); await p.click('[data-act=upkeytab]'); let o = await outcome(p); console.log('  bad keytab:', o); ok(o.startsWith('err'), 'a file that is not a keytab is refused');
    await f(p, 'ad.keytab').setInputFiles(`${UP}/idrac.keytab`); await p.click('[data-act=upkeytab]'); o = await outcome(p); ok(o.startsWith('ok'), `keytab: ${o}`);
    await f(p, 'ADCertValidationEnabled').uncheck(); await next();
    await f(p, 'ad.on').check(); await f(p, 'SSOEnabled').check(); await f(p, 'ad.domains').fill('example.test\nsub.example.test'); await f(p, 'ADTimeOut').fill('90');
    await f(p, 'cfgADDcSRVLookupEnable').nth(1).check(); await f(p, 'ADDomainServer').fill('dc1.example.test'); await f(p, 'ADDomainServer2').fill('192.0.2.10'); await next();
    await f(p, 'ADExtendedSchemaEnabled').nth(0).check(); await next(); await f(p, 'ADDracName').fill('idrac1'); await f(p, 'ADDracDomain').fill('example.test');
    let k = sent.length; await apply(p).click(); await hashIs(p, '#/adsummary'); console.log('  sent:', sent.slice(k).join('\n        ').slice(0, 400), '...');
    let x = await text(p); for (const want of ['example.test', 'sub.example.test', '90', 'dc1.example.test', '192.0.2.10', 'idrac1', 'Extended']) ok(x.includes(want), `extended: summary shows ${want}`); await shot(p, 'adsummary-extended');
    await go(p, 'admgmt'); await next(); await f(p, 'cfgADDcSRVLookupEnable').nth(0).check(); await f(p, 'cfgADDcSRVLookupbyUserdomain').nth(1).check(); await f(p, 'cfgADDcSRVLookupDomainName').fill('example.test'); await next();
    await f(p, 'ADExtendedSchemaEnabled').nth(1).check(); await next(); await f(p, 'cfgADGcSRVLookupEnable').nth(0).check(); await f(p, 'cfgADRootDomain').fill('example.test'); await next();
    await f(p, 'ADGroup1Name').fill('iDRAC Admins'); await f(p, 'ADGroup1Domain').fill('example.test'); await f(p, 'ADGroup1Priv.role').selectOption('511'); for (let i = 0; i < 4; i++) await next();
    k = sent.length; await apply(p).click(); await hashIs(p, '#/adsummary'); console.log('  sent:', sent.slice(k).join('\n        ').slice(-300));
    x = await text(p); for (const want of ['Standard', 'iDRAC Admins', 'Administrator', 'example.test']) ok(x.includes(want), `standard: summary shows ${want}`); await shot(p, 'adsummary-standard');
  },
  // Active Directory logins against a real directory, only when asked (docs/active-directory.md): AD_DOMAIN, AD_DC (domain
  // controller and global catalog address), AD_ADMIN and AD_READER (user:password, members of the groups of AD_GROUPS,
  // default idrac-admins,idrac-readers), AD_CA (optional: the directory's CA, then certificate validation is on). Standard
  // schema, role group 1 Administrator, role group 2 Read only; the test page with both users, their logins, a wrong
  // password; Active Directory is left disabled.
  async adlogin(p) {
    const { AD_DOMAIN: dom, AD_DC: dc, AD_ADMIN = '', AD_READER = '', AD_CA, AD_GROUPS = 'idrac-admins,idrac-readers' } = process.env;
    const cut = (s) => [s.slice(0, s.indexOf(':')), s.slice(s.indexOf(':') + 1)];
    const [admin, apw] = cut(AD_ADMIN), [reader, rpw] = cut(AD_READER), [ag, rg] = AD_GROUPS.split(',');
    if (!dom || !dc || !admin || !reader) { ok(false, 'adlogin: AD_DOMAIN, AD_DC, AD_ADMIN and AD_READER are needed'); return; }
    const next = () => p.click('#content .buttons button.main');
    await go(p, 'admgmt');
    if (AD_CA) { await f(p, 'ad.cafile').setInputFiles(AD_CA); await p.click('[data-act=upca]'); const o = await outcome(p); ok(o.startsWith('ok'), `directory CA: ${o}`); }
    if (AD_CA) await f(p, 'ADCertValidationEnabled').check(); else await f(p, 'ADCertValidationEnabled').uncheck();
    await next(); await f(p, 'ad.on').check(); await f(p, 'SSOEnabled').uncheck(); await f(p, 'ad.domains').fill(dom); await f(p, 'cfgADDcSRVLookupEnable').nth(1).check();
    for (const [k, x] of [['ADDomainServer', dc], ['ADDomainServer2', ''], ['ADDomainServer3', '']]) await f(p, k).fill(x);
    await next(); await f(p, 'ADExtendedSchemaEnabled').nth(1).check(); await next(); await f(p, 'cfgADGcSRVLookupEnable').nth(1).check();
    for (const [k, x] of [['ADGlobalCatalogDomain', dc], ['ADGlobalCatalogDomain2', ''], ['ADGlobalCatalogDomain3', '']]) await f(p, k).fill(x);
    await next(); await f(p, 'ADGroup1Name').fill(ag); await f(p, 'ADGroup1Domain').fill(dom); await f(p, 'ADGroup1Priv.role').selectOption('511');
    await next(); await f(p, 'ADGroup2Name').fill(rg); await f(p, 'ADGroup2Domain').fill(dom); await f(p, 'ADGroup2Priv.role').selectOption('1'); for (let i = 0; i < 3; i++) await next();
    const k = sent.length; await apply(p).click(); await hashIs(p, '#/adsummary'); console.log('  sent:', sent.slice(k).join('\n        '));
    const x = await text(p); for (const want of ['Standard', dom, dc, ag, rg, 'Administrator', 'Read only']) ok(x.includes(want), `summary shows ${want}`); await shot(p, 'adlogin-summary');
    // The test page: both users authenticated and authorized, each with its privileges.
    for (const [user, pw, privs] of [[admin, apw, /Login[\s\S]*Card Config[\s\S]*Debug Command/], [reader, rpw, /privileges gained:\s*Login\s*$/]]) {
      await go(p, 'adtest'); await f(p, 'dt.user').fill(`${user}@${dom}`); await f(p, 'dt.pw').fill(pw); await p.click('[data-act=test]'); const o = await outcome(p); ok(o.startsWith('ok'), `test ${user}: ${o}`);
      const r = await text(p); const log = await p.textContent('pre.testlog');
      for (const row of ['Ping directory server', 'Connect to directory server 1 (SSL)', 'Connect to global catalog 1 (SSL)', 'User authentication', 'User authorization']) ok(new RegExp(`${row.replace(/[()]/g, '\\$&')}\\s*Passed`).test(r), `test ${user}: ${row} passed`);
      ok(new RegExp(`Certificate validation\\s*${AD_CA ? 'Passed' : 'Disabled'}`).test(r), `test ${user}: certificate validation ${AD_CA ? 'passed' : 'disabled'}`);
      ok(privs.test(log.trim()), `test ${user}: privileges in the log`); await shot(p, `adlogin-test-${user}`);
    }
    // Logins: user@domain in the user field, the user and the domain field, domain\user, a wrong password; the read-only user
    // cannot turn Active Directory off.
    const login = async (user, pw, d) => {
      const c = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true }); const q = await c.newPage(); q.setDefaultTimeout(200000);
      await q.goto(url); await q.fill('#user', user); if (d) await q.fill('#domain', d); await q.fill('#password', pw); await q.press('#password', 'Enter');
      await q.waitForSelector('#content h1, .login .msg:not(:empty)'); await ready(q); return q;
    };
    const out = async (q) => { if (!(await q.locator('#user').count())) { await q.click('header .top > .lnk'); await q.waitForSelector('#user'); } await q.context().close(); };
    for (const [user, pw, d] of [[`${admin}@${dom}`, apw], [admin, apw, dom], [`${dom}\\${admin}`, apw]]) {
      const q = await login(user, pw, d); ok(await q.locator('#content h1').count() > 0, `login ${user}${d ? ` (domain ${d})` : ''}`); await out(q);
    }
    let q = await login(`${reader}@${dom}`, rpw); ok(await q.locator('#content h1').count() > 0, `login ${reader}`);
    // Its session has Login only (Dell's index.html says so): the setting is greyed and has no Apply, as on Dell's page.
    await go(q, 'dirservice'); await shot(q, 'adlogin-reader');
    ok(await q.locator('#content [data-f="dir.ad"]').isDisabled() && !(await q.locator('[data-apply]').count()), `${reader} cannot change a setting: greyed, no Apply`); await out(q);
    q = await login(`${admin}@${dom}`, `${apw}x`); ok(!(await q.locator('#content h1').count()), `wrong password refused: ${await q.textContent('.login .msg')}`); await out(q);
    await go(p, 'dirservice'); await f(p, 'dir.ad').uncheck(); await apply(p).click(); const d = await outcome(p); ok(d.startsWith('ok'), `Active Directory disabled: ${d}`); eq(last(), 'LDAPEnableMode:1', 'disabled: request');
  },
  // What the pages offer each user, by the privileges of its session (Dell's index.html), only when asked: RIGHTS_USERS =
  // "user:mask:password;..." (mask in decimal, as the iDRAC gives it: 511 Administrator, 1 Read only), local or directory
  // users that the caller made or configured. Nothing is changed: pages are only opened.
  async rights() {
    const users = (process.env.RIGHTS_USERS || '').split(';').filter(Boolean).map((x) => { const [u, m, ...pw] = x.split(':'); return [u, +m, pw.join(':')]; });
    if (!users.length) { ok(false, 'rights: RIGHTS_USERS is needed'); return; }
    const role = (m) => ({ 511: 'Administrator', 499: 'Operator', 1: 'Read only', 0: 'None' })[m] || 'Custom';
    for (const [user, m, pw] of users) {
      const q = await open(user, pw); const has = (bit) => (m & bit) !== 0;
      eq((await q.textContent('#tree .who')).split(', ').at(-1), role(m), `${user}: role`);
      const tree = async (id) => (await q.locator(`nav a[href="#/${id}"]`).count()) > 0;
      await go(q, 'rac'); eq(await tree('fwupdate'), has(2), `${user}: firmware update in the tabs`);
      await go(q, 'identify'); eq(await tree('diagnostics'), has(256), `${user}: diagnostics console in the tabs`);
      await go(q, 'services'); eq(await apply(q).count() === 1, has(2), `${user}: services Apply`); eq(await q.locator('#content [data-f]:not(:disabled)').count() > 0, has(2), `${user}: services controls usable`);
      await go(q, 'sel'); eq(await q.locator('[data-act=clear]').count() > 0, has(8), `${user}: Clear log`);
      await go(q, 'users'); eq(await q.locator('#content a[href^="#/usermenu"]').count() > 0, has(4), `${user}: user numbers are links`);
      await go(q, 'sysSummary'); eq(await q.locator('[data-act=power]').count() > 0, has(16), `${user}: quick launch power`);
      eq(await q.locator('[data-act=reset]').count() > 0, has(2), `${user}: quick launch reset of the iDRAC`);
      await shot(q, `rights-${user.replace(/\W/g, '_')}`); await q.click('header .top > .lnk'); await q.waitForSelector('#user'); await q.context().close();
    }
  },
  // Restarts the iDRAC: last, and only when asked.
  async reset(p) {
    await go(p, 'sysSummary'); await p.click('[data-act=reset]'); console.log('  asked:', await yes(p)); await p.waitForSelector('#user'); ok(/restarting/.test(await p.textContent('.msg')), `reset: ${await p.textContent('.msg')}`); eq(last(), 'iDracReset:1', 'reset: request');
    const t = Date.now(); let back = false;
    while (Date.now() - t < 900000) { await p.waitForTimeout(20000); const r = await p.evaluate(async () => { try { return (await fetch('/data/login', { method: 'POST', body: 'user=x&password=y', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status; } catch { return 0; } }); if (r === 200 && Date.now() - t > 60000) { back = true; break; } }
    ok(back, `the iDRAC answers again after ${Math.round((Date.now() - t) / 1000)} s`);
  },
};
const list = STEPS ? STEPS.split(',') : Object.keys(STEP).filter((x) => !['reset', 'adlogin', 'rights'].includes(x));
let p;
try {
  p = await open();
  for (const s of list) { console.log(`== ${s}`); try { await STEP[s](p); } catch (e) { ok(false, `${s}: ${e.message.split('\n')[0]}`); await shot(p, `error-${s}`); } if (await p.locator('#user').count()) { await p.context().close(); p = await open(); } }
} finally {
  try { if (p && !(await p.locator('#user').count())) { await p.click('header .top > .lnk'); await p.waitForSelector('#user', { timeout: 60000 }); } } catch (e) { console.log('no logout:', e.message.split('\n')[0]); }
  for (const e of new Set(errors)) console.log('console:', e);
  console.log(`qemu: ${n - bad}/${n} checks`); await b.close(); process.exit(bad ? 1 : 0);
}
