// What the pages send: the requests of docs/web-forms.csv, then the forms in a browser, on fixtures (login demo/demo).
import { chromium } from '/node_modules/playwright/index.mjs';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const URL_ = process.env.URL || 'http://127.0.0.1:8610/', SHOTS = process.env.SHOTS, SITE = process.env.SITE;
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } }; const eq = (a, b, m) => ok(a === b, `${m}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
const at = (f) => import(pathToFileURL(`${SITE}/js/${f}.js`).href);
const F = await at('forms'), { SETS } = await at('sets'), { settable } = await at('api'), { PAGES } = await at('pages');
const { FORMS, WRITABLE, esc } = F;
const csv = readFileSync('/w/docs/web-forms.csv', 'utf8').split('\n').slice(1).map((l) => l.split(',')[0]).filter(Boolean);

// ---------------------------------------------------------------- the list
for (const x of csv) ok(SETS[x], `sets.js: ${x}`);
for (const x of [...WRITABLE, 'setPEF', 'setAllPEFalerts']) ok(csv.includes(x), `csv: ${x}`);
ok(SETS.user_sshkey_rmv && SETS.LDAPEnableMode, 'names that were missing');
for (const id of Object.keys(FORMS)) ok(PAGES[id], `form without a page: ${id}`);
for (const x of ['clearRacLog', 'ADEnabled', 'logout', 'chuser', 'firmwareUpdate']) ok(!WRITABLE.has(x) && !settable(`${x}:1`), `${x} not writable`);
// the requests that are not pairs: only as the original pages make them
for (const q of ['killSession(12)', 'sendSNMPtrap(1)', 'sendSNMPtrap(8)', 'sendmail(a%40b.c,x%5C%2Cy,iDRAC%20Test%20Email%20Message)', 'PutWorkNotes(a%40020b)', 'vfkPartDetach:3,']) ok(settable(q), `allowed: ${q}`);
for (const q of ['killSession(a)', 'killSession(1),pwState:1', 'sendSNMPtrap(9)', 'sendSNMPtrap(0)', 'sendmail(a,b,c)', 'sendmail(a,b,iDRAC%20Test%20Email%20Message),x:1', 'PutWorkNotes()', 'PutWorkNotes(a b)', 'PutWorkNotes(a(b))', 'PutWorkNotes(a,b)', 'vfkPartDetach:3', 'vfkPartDetach:3,,', 'vfkPartFoo:1,']) ok(!settable(q), `refused: ${q}`);
eq(F.atEsc('a (b),c\\@'), 'a@020@028b@029@02cc\\\\@040', 'escapeStr');

// ---------------------------------------------------------------- the requests, as seen from the original pages
const answer = (o, pef = []) => ({ raw: (k) => o[k] ?? null, get: (k) => (o[k] ?? null), list: () => pef.map((e) => ({ get: (k) => e[k] })) });
const parse = (q) => Object.fromEntries(q.split(',').map((x) => [x.slice(0, x.indexOf(':')), decodeURIComponent(x.slice(x.indexOf(':') + 1)).replace(/\\(.)/g, '$1')]));
const round = (id, want, extra = {}) => {
  const a = answer({ ...parse(want), ...extra }), fields = F.fieldsOf(id, a), v = F.baseOf(fields, a); FORMS[id].fix?.(v, { amea: '1', get: a.get });
  eq(F.build(id, fields, v), want, id); ok(settable(want), `${id} allowed`);
  eq(F.missing(fields, v, { get: a.get }).join(), '', `${id}: missing`); eq(F.differences(id, fields, v, F.baseOf(fields, a)).join(), '', `${id}: differences`);
  // each name that is not answered stops the request
  for (const q of fields) { const b = answer({ ...parse(want), ...extra, [q.n]: null }), w = F.baseOf(fields, b); if (q.value === undefined) { ok(F.missing(fields, w, { get: b.get }).includes(q.n), `${id}: ${q.n} not answered`); let threw = false; try { F.build(id, fields, w); } catch { threw = true; } ok(threw || id === 'powerbudget', `${id}: ${q.n} not built`); } }
};
round('sol', 'serialOverLanEnabled:1,serialOverLanBaud:1,serialOverLanPriv:1');
// actions and forms of values typed only (remote file share, vFlash)
{
  const R = FORMS.remotefileshr.actions, v = { remoteFileshrUser: 'u', remoteFileshrPwd: 'p,w', remoteFileshrImage: '//h/s/a.iso' };
  const c = R.connect.build(v); eq(c, `remoteFileshrUser:u,remoteFileshrPwd:${esc('p,w')},remoteFileshrImage:${esc('//h/s/a.iso')},remoteFileshrAction:1`, 'share connect'); ok(settable(c), 'share connect allowed');
  ok(R.disconnect.build(v).endsWith(',remoteFileshrAction:0') && settable(R.disconnect.build(v)) && R.disconnect.confirm().length === 1 && R.disconnect.poll === 'remoteFileshrDisconnectStatus', 'share disconnect: asked first, then followed');
  ok(R.connect.check({ ...v, remoteFileshrImage: ' ' }) && !R.connect.check(v), 'share: image needed');
  ok(FORMS.remotefileshr.check.remoteFileshrPwd('a;b') && !FORMS.remotefileshr.check.remoteFileshrPwd('a§b!'.replace('§', 'x')), 'share: password characters');
  const V = FORMS.vflash; eq(V.build({ vfkSDEnable: '1', vfkSDInitialize: '1' }), 'vfkSDEnable:1', 'vflash apply'); eq(V.actions.initialise.build(), 'vfkSDInitialize:1', 'vflash initialise');
  ok(settable('vfkSDInitialize:1') && V.actions.initialise.off({}, { vfkSDEnable: '0' }) && !V.actions.initialise.off({}, { vfkSDEnable: '1' }) && V.actions.initialise.confirm().length === 1, 'vflash initialise: card enabled, asked first');
  const C = FORMS.vflashcreate, w = { vfkPartID: '3', vfkPartLabel: 'ab1', vfkPartEmu: '2', vfkPartSize: '100', vfkEmptPartCreate: '1' }; C.fix(w);
  const q = C.build(w); eq(q, 'vfkPartID:3,vfkPartLabel:AB1,vfkPartEmu:2,vfkPartSize:100,vfkEmptPartCreate:1', 'vflash create'); ok(settable(q), 'vflash create allowed');
  ok(C.check.vfkPartLabel('abcdefg') && C.check.vfkPartLabel('a b') && !C.check.vfkPartLabel('AB1') && C.check.vfkPartSize('0') && !C.check.vfkPartSize('4096'), 'vflash create checks');
  const fq = FORMS.vflashformat.build({ vfkPartID: '2', vfkPartFormatType: '4', vfkPartFormat: '1' }); eq(fq, 'vfkPartID:2,vfkPartFormatType:4,vfkPartFormat:1', 'vflash format'); ok(settable(fq) && FORMS.vflashformat.confirm().length === 1, 'vflash format allowed, asked first');
}
round('soladv', 'serialOverLanAccInt:100,serialOverLanSendThsh:200');
round('terminal', 'lineEditEnabled:1,deleteControl:1,echoControl:0,handshakingControl:0,newLineSeq:2,inputNewLineSeq:1');
round('seladvopt', 'OemEventFilteringEnabled:1');
round('firstboot', 'vmBootOnce:1,firstBootDevice:1');
round('serial', 'racSerialEnabled:0,racTimeout:300,racRedirectEna:1,racBaud:57600,racEscKey:%5E%5C%5C,racHistBuf:8192,racLoginCmd:,ipmiConMode:1,ipmiBaud:1,ipmiFlow:0,ipmiPrivLevel:1,scEnabled:0');
round('vkvmconfig', 'kvmEnabled:1,kvmMaxSessions:2,kvmPort:5900,kvmEncEnabled:1,localVideo:0,kvmPluginType:0,vmEncEnabled:0,vmFloppyEmul:1,vmAttachStatus:0,bootonceEnabled:1,kvmPort:5900', { kvmEncEnabled: 'AES', vmEncEnabled: 'NONE' });
round('networkadv', 'ipRangeEnabled:0,ipRangeAddress:192.168.1.1,ipRangeSubnetMask:255.255.255.0,ipBlockingEnabled:1,ipBlockingFailCount:10,ipBlockingFailWindow:120,ipBlockingPenaltyTime:200');
round('remotesyslog', 'remoteSyslogEnabled:1,remoteSyslogSvr1:192.0.2.10,remoteSyslogSvr2:log.example.com,remoteSyslogSvr3:2001%5C%3Adb8%5C%3A%5C%3A1,remoteSyslogPort:1514');
round('lpefdest', 'snmpCommunity:labcommunity,snmpTrapIP1:192.0.2.11,snmpTrapDest1Ena:1,snmpTrapIP2:0.0.0.0,snmpTrapDest2Ena:0,snmpTrapIP3:0.0.0.0,snmpTrapDest3Ena:0,snmpTrapIP4:0.0.0.0,snmpTrapDest4Ena:0,snmpV6TrapIP1:2001%5C%3Adb8%5C%3A%5C%3A2,snmpV6TrapDest1Ena:1,snmpV6TrapIP2:%5C%3A%5C%3A,snmpV6TrapDest2Ena:0,snmpV6TrapIP3:%5C%3A%5C%3A,snmpV6TrapDest3Ena:0,snmpV6TrapIP4:%5C%3A%5C%3A,snmpV6TrapDest4Ena:0');
round('lpefemail', 'pm_str_email_server_address:192.0.2.13,pm_bool_email_alert1_enabled:1,pm_str_email_alert1_destination:lab%40example.com,pm_str_email_alert1_body:Fan%5C%2C%20temp%5C%3A%20%5C(a%5C%3Db%5C%26c%5C%3F%5C)%2010%25,pm_bool_email_alert2_enabled:0,pm_str_email_alert2_destination:,pm_str_email_alert2_body:,pm_bool_email_alert3_enabled:0,pm_str_email_alert3_destination:,pm_str_email_alert3_body:,pm_bool_email_alert4_enabled:0,pm_str_email_alert4_destination:,pm_str_email_alert4_body:');
round('services', 'webEnabled:1,webTimeout:2400,sshEnabled:1,sshTimeout:0x384,telnetEnabled:0,telnetTimeout:900,racadmEnabled:1,snmpEnabled:1,snmpCommunityServices:labcommunity,asrEnabled:0,scEnabled:0,romDisabled:0,racadmDisabled:0,websslEncryption:0,webHTTPPort:80,webHTTPSPort:443,sshPort:22,telnetPort:23');
round('powerbudget', 'pbtEnabled:1,pbThreshWatts:450');
eq(F.build('powerbudget', FORMS.powerbudget.fields, { pbtEnabled: '0', pbThreshWatts: '450' }), 'pbtEnabled:0,', 'power cap off'); ok(settable('pbtEnabled:0,'), 'power cap off allowed');
const net = 'netMode:1,netEnabled:1,autoNeg:1,netSpeed:1,duplex:1,nicMTU:1500,dnsEnabled:0,hostname:idrac-lab,dhcpForDNSDomain:0,dnsDomain:,v4Enabled:1,v4DHCPEnabled:0,v4IPAddr:192.0.2.10,v4Gateway:192.0.2.1,v4NetMask:255.255.255.0,v4DHCPServers:0,v4DNS1:0.0.0.0,v4DNS2:0.0.0.0,v6Enabled:0,v6DHCPEnabled:1,v6Addr:%5C%3A%5C%3A,v6Prefix:64,v6Gateway:%5C%3A%5C%3A,v6DHCPServers:0,v6DNS1:%5C%3A%5C%3A,v6DNS2:%5C%3A%5C%3A,ipmiLAN:0,ipmiMinPriv:4,ipmiKey:0000000000000000000000000000000000000000,vlan:0,vlanID:1,vlanPriority:0,scEnabled:0';
round('network', net, { ameaPresent: '1', totalSharedLOMs: '4' });
{ // what the original page switches off before it sends; a network mode that it would not show
  const v = { ...parse(net), netMode: '2', autoNeg: '0', v4DHCPServers: '1', v6DHCPEnabled: '0', v6DHCPServers: '1', dhcpForDNSDomain: '1' }; FORMS.network.fix(v);
  eq([v.autoNeg, v.v4DHCPServers, v.v6DHCPServers, v.dhcpForDNSDomain].join(), '1,0,0,0', 'network: forced values');
  const e = { get: (k) => ({ ameaPresent: '0', totalSharedLOMs: '2' })[k] }; eq(F.missing(FORMS.network.fields, { ...parse(net), netMode: '0' }, e).join(), 'netMode', 'network: unknown mode');
}
const pef = [1, 4].map((i) => ({ PEFNumber: String(i), PEFAction: i === 4 ? '8' : '0', PEFAlert: '1', PEFName: `e${i}` })), pa = answer({ PEFglobal: '1' }, pef), pfs = F.fieldsOf('listpef', pa);
eq(F.build('listpef', pfs, F.baseOf(pfs, pa)), 'setAllPEFalerts:1,setPEF(1,0,1,4,8,1)', 'pef');
eq(F.build('identify', FORMS.identify.fields, { IdentifyEnable: '1', IdentifyTimeout: '60' }), 'IdentifyEnable:1,IdentifyTimeout:60', 'identify');
{ const v = { IdentifyEnable: '0', IdentifyTimeout: '60' }; FORMS.identify.fix(v); eq(F.build('identify', FORMS.identify.fields, v), 'IdentifyEnable:0,IdentifyTimeout:0', 'identify off'); }
{ const v = { firstBootDevice: '17', vmBootOnce: '0' }; FORMS.firstboot.fix(v); eq(v.vmBootOnce, '1', 'vFlash partition: once'); }

// ---------------------------------------------------------------- hostile values: one value stays one value
const hostile = ['a,telnetEnabled:1', 'a&set=b:1', 'x\\', '\\,\\', 'a=b?c#d/e', "'\"<b>&amp;", '%2C%5C', 'é漢😀', 'a b+c;d|e', '(1)', '::', ' lead', 'trail ', '\u0007'];
for (const x of hostile) {
  const q = `racLoginCmd:${esc(x)}`; ok(settable(q), `allowed: ${x}`); ok(!/[,&#?=\s]/.test(esc(x)) && encodeURI(`/data?set=${q}`).length >= q.length, `escaped: ${x}`);
  eq(decodeURIComponent(esc(x)).replace(/\\(.)/gs, '$1'), x, 'there and back'); eq(new URL(`http://h/data?set=${q}`).search, `?set=${q.replace(/'/g, '%27')}`, `URL keeps ${x}`);
}
for (const q of ['', ',', 'a', 'webEnabled', 'webEnabled:1,', ',webEnabled:1', 'webEnabled:1&x=1', 'webEnabled:1#', 'webEnabled:a b', 'webEnabled:1,unknown:1', 'webEnabled:1:2', 'setPEF(1,0,1)', 'setAllPEFalerts:1,setPEF(1,3,1)', 'setAllPEFalerts:1,setPEF(1,0)', 'setAllPEFalerts:1,setPEF(1,0,1),pwState:1', 'pbtEnabled:0,,', 'constructor:1', 'webEnabled:1\n', 'racLoginCmd:\\,']) ok(!settable(q), `refused: ${JSON.stringify(q)}`);
{ let threw = 0; for (const [k, v] of [['snmpTrapIP1', '1.2.3.4,x:1'], ['snmpTrapDest1Ena', undefined]]) try { const o = {}; for (const f of FORMS.lpefdest.fields) o[f.n] = '0'; o[k] = v; F.build('lpefdest', FORMS.lpefdest.fields, o); } catch { threw++; } eq(threw, 2, 'not built'); }

// ---------------------------------------------------------------- checks
const env = { amea: '1', get: (k) => ({ webHTTPPort: '80', webHTTPSPort: '443', sshPort: '22', telnetPort: '23', kvmPort: '5900', minPPCwatts: '180', maxPPCwatts: '600' })[k] ?? null };
const check = (id, over) => { const v = {}; for (const f of FORMS[id].fields) v[f.n] = f.kind === 'text' ? '' : '0'; return F.validate(id, FORMS[id].fields, { ...v, ...over }, env); };
const cases = [['services', 'webTimeout', ['60', '10800', '0x3C', '0060'], ['', '59', '10801', '-1', '6.5', 'abc', ' 60', '0x', '1e3']], ['services', 'sshTimeout', ['0', '60', '10800', '0x384'], ['', '59', '10801']],
  ['services', 'snmpCommunityServices', ['public', ' a '], ['', '  ', 'é'], { snmpEnabled: '1' }], ['services', 'snmpCommunityServices', ['', 'é'], [], { snmpEnabled: '0' }],
  ['serial', 'racTimeout', ['0', '60', '1920'], ['59', '1921', ''], { racSerialEnabled: '1' }], ['serial', 'racTimeout', ['59'], [], { racSerialEnabled: '0' }], ['serial', 'racHistBuf', ['1', '8192'], ['0', '8193'], { racSerialEnabled: '1' }],
  ['soladv', 'serialOverLanAccInt', ['1', '255'], ['0', '256', '']], ['networkadv', 'ipBlockingFailCount', ['2', '16'], ['1', '17'], { ipBlockingEnabled: '1' }], ['networkadv', 'ipBlockingPenaltyTime', ['10', '65535'], ['9', '65536'], { ipBlockingEnabled: '1' }],
  ['remotesyslog', 'remoteSyslogPort', ['514', '0x202', '01002', '65535'], ['0', '65536', '80', '0x50', '0120', '5900', '', '08']], ['remotesyslog', 'remoteSyslogSvr1', ['', 'a-b.c', '::1', '192.0.2.1'], ['a b', 'a,b', 'a/b', 'é']],
  ['lpefdest', 'snmpTrapIP1', ['0.0.0.0', '', '192.0.2.1'], ['127.0.0.1', '224.0.0.1', '192.0.2.0', '192.0.2.255', '1.2.3', '1.2.3.4.5', 'a'], { snmpTrapDest1Ena: '0' }], ['lpefdest', 'snmpTrapIP1', ['192.0.2.1'], ['', '0.0.0.0'], { snmpTrapDest1Ena: '1' }],
  ['lpefdest', 'snmpV6TrapIP1', ['::', '2001:db8::1', 'FE80::1'], ['1::2::3', 'g::', 'x', '1.2.3.4'], { snmpV6TrapDest1Ena: '0' }], ['lpefemail', 'pm_str_email_alert1_destination', ['', 'a@b.c', 'a.b+c@x-y.example'], ['a', '@b', 'a@', 'a b@c', 'a@b@c', 'a.@b.c', 'a@.b', 'a@b.', 'a@b_c'], { pm_bool_email_alert1_enabled: '0' }],
  ['lpefemail', 'pm_str_email_alert1_destination', ['a@b.c'], [''], { pm_bool_email_alert1_enabled: '1' }], ['lpefemail', 'pm_str_email_alert1_body', ['', 'a, b: (c)'], ['é']],
  ['network', 'ipmiKey', ['', 'aB', '0'.repeat(40)], ['a', 'xy', '0'.repeat(42)]], ['powerbudget', 'pbThreshWatts', ['180', '600'], ['179', '601', '0180', '', '200.5'], { pbtEnabled: '1' }], ['powerbudget', 'pbThreshWatts', ['1'], [], { pbtEnabled: '0' }],
  ['identify', 'IdentifyTimeout', ['0', '255'], ['', '256', '0x1', '-1'], { IdentifyEnable: '1' }]];
for (const [id, name, good, wrong, over = {}] of cases) { for (const x of good) ok(!check(id, { ...over, [name]: x })[name], `${id}.${name} takes ${JSON.stringify(x)}`); for (const x of wrong) ok(check(id, { ...over, [name]: x })[name], `${id}.${name} refuses ${JSON.stringify(x)}`); }
ok(check('services', { webTimeout: '\ud800' }).webTimeout && check('serial', { racLoginCmd: '\ud800' }).racLoginCmd, 'half a character');
{ const f = FORMS.remotesyslog.fields, d = (a, b) => F.differences('remotesyslog', f, { remoteSyslogPort: a }, { remoteSyslogPort: b }).join(); eq(d('0x202', '514'), '', 'hex read back'); eq(d('01002', '514'), '', 'octal read back'); eq(d('514', '515'), 'remoteSyslogPort', 'another port'); }
{ const f = FORMS.lpefdest.fields, d = (a, b) => F.differences('lpefdest', f, { snmpV6TrapIP1: a }, { snmpV6TrapIP1: b }).join(); eq(d('2001:DB8:0::2', '2001:db8::2'), '', 'same IPv6'); eq(d('', '::'), '', 'no IPv6'); }
{ // the attach state
  const b4 = FORMS.vkvmconfig.before, get = (o) => async () => answer(o);
  ok((await b4({ vmAttachStatus: '0' }, { vmAttachStatus: '1' }, get({ vfkEnable: '0', remoteFileshrStatus: '1' }))).stop, 'share connected'); ok((await b4({ vmAttachStatus: '0' }, { vmAttachStatus: '1' }, get({ vfkEnable: '0' }))).stop, 'share unknown');
  eq((await b4({ vmAttachStatus: '0' }, { vmAttachStatus: '1' }, get({ vfkEnable: '0', remoteFileshrStatus: '0' }))).ask.length, 0, 'detach'); eq((await b4({ vmAttachStatus: '2' }, { vmAttachStatus: '1' }, get({ vfkEnable: '1' }))).ask.length, 1, 'vFlash active');
}

// ---------------------------------------------------------------- browser
const b = await chromium.launch(); const errors = [];
const until = async (p, f, arg, ms = 10000) => { const t = Date.now(); while (!(await p.evaluate(f, arg).catch(() => false))) { if (Date.now() - t > ms) throw new Error(`timeout: ${f} ${arg ?? ''} ${await p.locator('.outcome').allTextContents()} ${await p.locator('.banner, [role=alert]').allTextContents()}`); await p.waitForTimeout(30); } };
const ready = async (p) => { await until(p, () => !document.querySelector('.wait') && !document.documentElement.hasAttribute('data-busy') && document.querySelector('#content h1')); await p.waitForTimeout(120); };
const go = async (p, id) => { await p.evaluate((x) => { location.hash = x; }, `#/${id}`); await ready(p); };
const again = async (p, id) => { await go(p, 'about'); await go(p, id); };
const post = (p, cmd) => p.evaluate(async (c) => (await fetch(`/test/${c}`, { method: 'POST' })).text(), cmd);
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };
const f = (p, k) => p.locator(`#content [data-f="${k}"]`);
const sets = async (p) => JSON.parse(await post(p, 'seen')).seen.map((x) => x[1]).filter((x) => x.startsWith('/data?set=')).map((x) => x.slice(10));
const apply = (p) => p.locator('[data-apply]');
const outcome = async (p, kind) => { await until(p, (k) => document.querySelector(`.outcome.${k}`), kind); await p.waitForTimeout(80); return p.textContent('.outcome'); };
const open = async (o = {}) => { const c = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', ...o }); const p = await c.newPage(); p.setDefaultTimeout(8000);
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); }); p.on('pageerror', (e) => errors.push(e.stack));
  await p.goto(URL_); await p.fill('#user', 'demo'); await p.fill('#password', 'demo'); await p.press('#password', 'Enter'); await ready(p); return p; };
let p = await open(); await post(p, 'reset');
{ const py = JSON.parse(await post(p, 'settable')), js = [...WRITABLE].sort(); ok(JSON.stringify(py) === JSON.stringify(js), `serve.py has the same names: ${py.filter((x) => !js.includes(x))} / ${js.filter((x) => !py.includes(x))}`); }

// every page: nothing sent by looking, Apply off, locked fields off
const route = (id) => (PAGES[id].param ? `${id}/2` : id);
for (const [id, d] of Object.entries(FORMS)) {
  if (PAGES[id].steps) continue; // a wizard: Finish on its last step, tested below
  await go(p, route(id)); const always = !!d.always;
  if (d.noApply) { if (id !== 'fwupdate') ok(await apply(p).count() === 0 && await p.locator('[data-act]').count() > 0, `${id}: actions only`); continue; }
  if (await apply(p).count() !== 1) { ok(false, `${id}: Apply`); continue; }
  ok(await apply(p).isDisabled() === !always, `${id}: Apply off`);
  for (const q of typeof d.fields === 'function' ? [] : d.fields) { const e = f(p, q.n); if (q.hidden) { eq(await e.count(), 0, `${id}: ${q.n} hidden`); continue; } ok(await e.count() > 0, `${id}: ${q.n} drawn`); if (q.lock) ok(await e.first().isDisabled(), `${id}: ${q.n} locked`); }
  ok(await p.locator('#content [data-f]:not(:disabled)').count() > 0, `${id}: something can be changed`);
  const others = await p.locator('#content [data-set]:not([data-f]):not(:disabled):not([aria-disabled])').count(); eq(others, 0, `${id}: others disabled`);
  await shot(p, `form-${id}`);
}
eq((await sets(p)).length, 0, 'nothing sent by looking');

// change, undo, save, read back
await go(p, 'soladv'); const was = await f(p, 'serialOverLanAccInt').inputValue();
await f(p, 'serialOverLanAccInt').fill('77'); ok(await apply(p).isEnabled(), 'Apply on'); await f(p, 'serialOverLanAccInt').fill(was); ok(await apply(p).isDisabled(), 'Apply off again');
await f(p, 'serialOverLanAccInt').fill('0'); await apply(p).click(); await p.waitForTimeout(100);
ok((await p.textContent('.fielderr')).includes('1 to 255') && await f(p, 'serialOverLanAccInt').getAttribute('aria-invalid') === 'true', 'message next to the field'); ok(await p.evaluate(() => document.activeElement.dataset.f === 'serialOverLanAccInt' && !!document.getElementById(document.activeElement.getAttribute('aria-describedby'))), 'focus and description'); eq((await sets(p)).length, 0, 'not sent'); await shot(p, 'error');
await f(p, 'serialOverLanAccInt').fill('77'); eq(await p.locator('.fielderr').count(), 0, 'message gone');
await post(p, 'set-slow-400'); await apply(p).click(); await outcome(p, 'busy'); ok(await apply(p).isDisabled() && await f(p, 'serialOverLanAccInt').isDisabled(), 'saving: locked'); await shot(p, 'saving');
eq(await outcome(p, 'ok'), 'Saved.', 'saved'); eq(await p.evaluate(() => document.activeElement.id), 'outcome', 'focus on the result'); ok((await sets(p))[0].startsWith('serialOverLanAccInt:77,serialOverLanSendThsh:'), 'request'); eq(await f(p, 'serialOverLanAccInt').inputValue(), '77', 'read back'); ok(await apply(p).isDisabled(), 'Apply off after'); await shot(p, 'saved');
const seen = JSON.parse(await post(p, 'seen')).seen.map((x) => x[1]); ok(seen.findLastIndex((x) => x.startsWith('/data?get=')) > seen.findLastIndex((x) => x.startsWith('/data?set=')), 'get after set');
await f(p, 'serialOverLanAccInt').fill('78'); eq(await p.locator('.outcome.ok').count(), 0, 'result gone at the next change');
// a value that the iDRAC did not keep
await post(p, 'stuck-serialOverLanAccInt'); await apply(p).click(); const diff = await outcome(p, 'warn'); ok(/sent 78, read back 77/.test(diff), diff); await shot(p, 'differs'); await post(p, 'stuck-');
// errors
for (const [fault, want, kind, stuck] of [['error', /Not saved.*<b>no<\/b>/, 'err'], ['403', /Not saved.*only lets readings/, 'err'], ['500', /may have been saved or not/, 'err', true], ['drop', /may have been saved or not/, 'err', true], ['backbad', /could not be read again/, 'warn', true]]) {
  await again(p, 'soladv'); await f(p, 'serialOverLanAccInt').fill('90'); const k = (await sets(p)).length; await post(p, `set-${fault}`); await apply(p).click(); const o = await outcome(p, kind);
  ok(want.test(o), `${fault}: ${o}`); const sent = await sets(p); ok(sent.length - k === 1, `${fault}: sent once`); ok(await apply(p).isDisabled() === !!stuck, `${fault}: Apply`); eq(await p.locator('.outcome b').count(), 0, 'no markup'); eq(await f(p, 'serialOverLanAccInt').inputValue(), '90', `${fault}: typing kept`);
  await post(p, 'reset');
}
errors.splice(0); // the faults above
// hostile text, through the page
await go(p, 'serial'); await f(p, 'racSerialEnabled').check(); const h1 = 'a,b:(c)=&?\\ %"<x>\'é'; await f(p, 'racLoginCmd').fill(h1); await apply(p).click(); await outcome(p, 'ok'); eq(await f(p, 'racLoginCmd').inputValue(), h1, 'kept'); ok((await sets(p)).at(-1).includes(`racLoginCmd:${esc(h1).replace(/'/g, '%27')},ipmiConMode`), 'escaped');
ok(await f(p, 'ipmiBaud').isDisabled() && await f(p, 'racTimeout').isEnabled(), 'serial: one side'); await f(p, 'racSerialEnabled').uncheck(); ok(await f(p, 'ipmiBaud').isEnabled() && await f(p, 'racTimeout').isDisabled(), 'serial: other side');
// confirmations, Cancel first
await go(p, 'services'); const base = (await sets(p)).length;
await f(p, 'sshEnabled').setChecked(!(await f(p, 'sshEnabled').isChecked())); const wasSsh = !(await f(p, 'sshEnabled').isChecked());
if (!wasSsh) { await apply(p).click(); await outcome(p, 'ok'); await f(p, 'sshEnabled').uncheck(); }
if (await f(p, 'telnetEnabled').isChecked()) { await f(p, 'telnetEnabled').uncheck(); } const k0 = (await sets(p)).length;
await apply(p).click(); await until(p, () => document.querySelector('dialog[open]')); eq(await p.evaluate(() => document.activeElement.textContent), 'Cancel', 'Cancel by default'); await shot(p, 'confirm');
ok((await p.textContent('dialog')).includes('SSH will refuse'), 'sentence'); await p.keyboard.press('Enter'); await p.waitForTimeout(150); eq(await p.locator('dialog').count(), 0, 'closed'); eq((await sets(p)).length, k0, 'nothing sent'); ok(await apply(p).isEnabled() && !(await f(p, 'sshEnabled').isChecked()), 'typing kept');
await apply(p).click(); await p.keyboard.press('Escape'); await p.waitForTimeout(100); eq((await sets(p)).length, k0, 'Escape'); await apply(p).click(); await p.click('[data-yes]'); await outcome(p, 'ok'); ok((await sets(p)).at(-1).includes('sshEnabled:0,'), 'sent after yes');
for (const [name, text] of [['telnetEnabled', 'Telnet'], ['snmpEnabled', 'SNMP']]) { if (await f(p, name).isChecked()) { await f(p, name).uncheck(); await apply(p).click(); await outcome(p, 'ok'); } await f(p, name).check(); await apply(p).click(); await until(p, () => document.querySelector('dialog[open]')); ok((await p.textContent('dialog')).includes(text), `${text} asks`); await p.click('[data-yes]'); await outcome(p, 'ok'); }
// secrets: as they are, never in a message
await post(p, 'data-snmpCommunityServices=%20se,cr%3At%20'); await again(p, 'services'); await f(p, 'asrEnabled').click(); await apply(p).click(); await outcome(p, 'ok'); ok((await sets(p)).at(-1).includes(`snmpCommunityServices:${esc(' se,cr:t ')},`), 'untouched secret as it was');
await post(p, 'stuck-snmpCommunityServices'); await f(p, 'snmpCommunityServices').fill('hidden-word'); await apply(p).click(); const sec = await outcome(p, 'warn'); ok(!/hidden-word|se,cr/.test(sec) && /communit/i.test(sec), sec); await post(p, 'stuck-'); await post(p, 'reset');
await go(p, 'network'); ok(await p.locator('#content [data-f]:not(:disabled)').evaluateAll((l) => l.every((e) => ['ipmiLAN', 'ipmiMinPriv', 'ipmiKey'].includes(e.dataset.f))), 'network: IPMI only');
if (!(await f(p, 'ipmiLAN').isChecked())) await f(p, 'ipmiLAN').check(); else await f(p, 'ipmiMinPriv').selectOption({ index: 1 }); await apply(p).click(); await until(p, () => document.querySelector('dialog[open]')); await p.click('[data-yes]'); await outcome(p, 'ok'); ok((await sets(p)).at(-1).includes(',ipmiKey:'.concat('0'.repeat(40), ',vlan:')), 'network: key as it was');
// a name that is not answered, a mode that the page does not know
await post(p, 'data-kvmPluginType='); await go(p, 'vkvmconfig'); await f(p, 'vmFloppyEmul').click(); let k1 = (await sets(p)).length; await apply(p).click(); ok(/did not give every value/.test(await outcome(p, 'err')), 'missing value'); eq((await sets(p)).length, k1, 'missing value: not sent'); await post(p, 'reset');
// virtual console
await again(p, 'vkvmconfig'); await f(p, 'kvmEnabled').uncheck(); ok(await f(p, 'kvmMaxSessions').isDisabled(), 'console off greys'); await apply(p).click(); await p.click('[data-yes]'); await outcome(p, 'ok'); ok(/^kvmEnabled:0,.*kvmPort:5900,.*,kvmPort:5900$/.test((await sets(p)).at(-1)), 'port twice, unchanged');
await post(p, 'data-remoteFileshrStatus=1'); await f(p, 'vmAttachStatus').selectOption('0').catch(() => {}); if (await apply(p).isDisabled()) await f(p, 'vmAttachStatus').selectOption('1'); await apply(p).click(); await p.waitForTimeout(400); if (await p.locator('dialog[open]').count()) await p.click('dialog .grey'); await post(p, 'reset');
// events
await again(p, 'listpef'); await p.locator('[data-f^="alert."]').first().click(); await f(p, 'setAllPEFalerts').first().click(); await p.locator('[data-f^="act."][value="4"]:not(:disabled)').first().check(); await apply(p).click(); await outcome(p, 'ok'); ok(/^setAllPEFalerts:[01],setPEF\(1,4,0,3,/.test((await sets(p)).at(-1)), (await sets(p)).at(-1)); await p.click('#pef-all'); ok(await apply(p).isEnabled(), 'every event');
// power cap: three fields, one value
await again(p, 'powerbudget'); await p.fill('[data-d=btu]', '1000'); eq(await f(p, 'pbThreshWatts').inputValue(), '293', 'BTU'); await p.fill('[data-d=pct]', '50'); eq(await f(p, 'pbThreshWatts').inputValue(), '390', 'percent'); await apply(p).click(); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'pbtEnabled:1,pbThreshWatts:390', 'cap'); await f(p, 'pbtEnabled').uncheck(); ok(await p.locator('[data-d=btu]').isDisabled(), 'greyed'); await apply(p).click(); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'pbtEnabled:0,', 'cap off');
// identification
await go(p, 'identify'); await f(p, 'IdentifyEnable').check(); await f(p, 'IdentifyTimeout').fill('60'); await apply(p).click(); ok(/no reading/.test(await outcome(p, 'ok')), 'no read back'); eq((await sets(p)).at(-1), 'IdentifyEnable:1,IdentifyTimeout:60', 'identify'); ok(!(await f(p, 'IdentifyEnable').isChecked()), 'opens unchecked');
// vFlash boot device
await go(p, 'firstboot'); await f(p, 'firstBootDevice').selectOption('17'); ok(await f(p, 'vmBootOnce').isChecked() && await f(p, 'vmBootOnce').isDisabled(), 'once'); await post(p, 'set-lib'); await apply(p).click(); ok(/boot device/.test(await outcome(p, 'err')), 'status of the vFlash'); eq((await sets(p)).at(-1), 'vmBootOnce:1,firstBootDevice:17', 'partition');
// buttons of their own: the question, the request, the page read again
const yes = async (p) => { await until(p, () => document.querySelector('dialog[open]')); await p.click('[data-yes]'); };
await go(p, 'sel'); await p.click('[data-act=clear]'); await yes(p); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'clearSEL:1', 'clear SEL'); ok(/empty/.test(await p.textContent('#content')), 'log read again');
await go(p, 'raclog'); await p.click('[data-act=clear]'); await until(p, () => document.querySelector('dialog[open]')); await p.click('dialog .grey'); await p.waitForTimeout(100); ok((await sets(p)).at(-1) !== 'clearRACLog:1', 'cancelled: not sent');
await go(p, 'sessions'); eq(await p.locator('[data-act=kill]').count(), 1, 'one session can be ended'); await p.click('[data-act=kill][data-arg="7"]'); await yes(p); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'killSession(7)', 'kill'); eq(await p.locator('[data-act=kill]').count(), 0, 'session gone');
await go(p, 'lpefdest'); await p.click('[data-act=test][data-arg="1"]'); ok(/trap sent/.test(await outcome(p, 'ok')), 'trap'); eq((await sets(p)).at(-1), 'sendSNMPtrap(1)', 'trap 1');
let k4 = (await sets(p)).length; await f(p, 'snmpV6TrapDest2Ena').uncheck(); await p.click('[data-act=test][data-arg="6"]'); ok(/disabled/.test(await outcome(p, 'err')), 'IPv6 destination off'); eq((await sets(p)).length, k4, 'not sent');
await f(p, 'snmpTrapIP2').fill('300.1.1.1'); await f(p, 'snmpTrapDest2Ena').check(); await p.click('[data-act=test][data-arg="2"]'); ok(/IPv4/.test(await outcome(p, 'err')), 'address checked'); eq((await sets(p)).length, k4, 'not sent');
await go(p, 'lpefemail'); await f(p, 'pm_str_email_alert1_body').fill('a,b (c)'); await p.click('[data-act=test][data-arg="1"]'); await outcome(p, 'ok'); eq((await sets(p)).at(-1), `sendmail(a%40example.org,${esc('a,b (c)')},iDRAC%20Test%20Email%20Message)`, 'test e-mail, as shown');
await post(p, 'reset'); await go(p, 'worknotes'); await f(p, 'PutWorkNotes').fill(' a (b), c&'); await apply(p).click(); ok(/&/.test(await p.textContent('.fielderr')), 'no &'); await f(p, 'PutWorkNotes').fill(' a (b), c '); await apply(p).click(); await outcome(p, 'ok');
eq((await sets(p)).at(-1), 'PutWorkNotes(a%40020%40028b%40029%4002c%40020c)', 'work note'); ok((await p.textContent('#content')).includes('a (b), c'), 'note read back'); eq(await f(p, 'PutWorkNotes').inputValue(), '', 'field empty again');
await go(p, 'powermonitor'); await p.click('[data-act=reset][data-arg="2"]'); await yes(p); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'resetEntity:2', 'peaks');
await go(p, 'powersupplies'); await f(p, 'psRedundancyPolicySet').selectOption('1'); await apply(p).click(); await yes(p); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'psRedundancyPolicySet:1', 'no redundancy, asked');
await f(p, 'psRedundancyPolicySet').selectOption('R'); await apply(p).click(); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'psRedundancyPolicySet:8', 'highest mode');
await post(p, 'data-psRedundancyPolicy=' + encodeURIComponent('<redundancyCapability>2</redundancyCapability><redundancyPolicy>2</redundancyPolicy>')); await again(p, 'powersupplies'); ok(await f(p, 'psRedundancyPolicySet').isDisabled(), 'one mode: nothing to choose');
await go(p, 'powercontrol'); ok(!(await p.locator('[data-f=pwState][value="1"]').count()), 'on: no power on'); await apply(p).click(); await yes(p); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'pwState:0', 'power off by default');
await post(p, 'reset'); await go(p, 'smartcard'); await f(p, 'scEnabled').selectOption('1'); await apply(p).click(); await until(p, () => document.querySelector('dialog[open]')); ok((await p.textContent('dialog')).includes('remote RACADM'), 'smart card asks'); await p.click('[data-yes]'); await outcome(p, 'ok');
eq((await sets(p)).at(-1), 'scEnabled:1,scCRLCheck:0,ipmiLAN:0,racSerialEnabled:0', 'smart card on'); await f(p, 'scEnabled').selectOption('0'); await apply(p).click(); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'scEnabled:0,scCRLCheck:0', 'smart card off');
await go(p, 'dirservice'); await f(p, 'dir.ldap').check(); ok(!(await f(p, 'dir.ad').isChecked()), 'one or the other'); await apply(p).click(); await until(p, () => location.hash === '#/ldapsummary'); eq((await sets(p)).at(-1), 'LDAPEnableMode:3', 'LDAP chosen');
await go(p, 'dirservice'); await f(p, 'dir.ldap').uncheck(); await apply(p).click(); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'LDAPEnableMode:1', 'none');
await go(p, 'sshview/2'); ok(await f(p, 'rmv.2').isDisabled() && await f(p, 'rmv.1').isEnabled(), 'empty keys'); await f(p, 'rmv.1').check(); await apply(p).click(); await yes(p); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'user_sshkey_rmv_idx:2,user_sshkey_rmv:1000', 'key removed');
// vFlash partitions: one request per kind, a bit mask with a trailing comma
await go(p, 'vflashmanage'); ok(await f(p, 'ro.1').isDisabled() && await f(p, 'at.1').isEnabled(), 'attached: read only fixed'); await f(p, 'at.1').uncheck(); await apply(p).click(); await yes(p); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'vfkPartDetach:1,', 'detach');
await p.click('[data-act=delete][data-arg="1"]'); await yes(p); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'vfkPartDelete:1', 'delete partition');
// certificate signing request: Dell's checks, the GET, then the file
await go(p, 'csr'); await p.click('[data-act=generate]'); ok(/letters, digits and spaces/.test(await p.textContent('.fielderr')), 'csr: state name with a hyphen');
await f(p, 'stateName').fill('IDF'); await f(p, 'commonName').fill('idrac (lab)'); await p.click('[data-act=generate]'); ok(/- \. _/.test(await p.textContent('.fielderr')), 'csr: characters');
await f(p, 'commonName').fill('idrac lab'); await f(p, 'email').fill('a@b.example');
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=generate]')]); eq(dl.suggestedFilename(), 'csr.txt', 'csr: file'); await outcome(p, 'ok');
ok(JSON.parse(await post(p, 'seen')).seen.some((x) => x[1] === '/bindata?set=serverCSR(idrac%40020lab,Example,Lab,Paris,IDF,FR,a%40040b.example)'), 'csr: request');
// generic LDAP wizard: Next checks the step; Finish sends eight requests in Dell's order
{ await go(p, 'ldapmgmt'); const k0 = (await sets(p)).length; const next = () => p.click('#content .buttons button.main');
  await next(); ok(/CA certificate/.test(await outcome(p, 'err')), 'ldap: validation needs a CA certificate'); await f(p, 'xGLCertValidationEnabled').uncheck(); await next();
  ok(await f(p, 'gl.on').count() === 1, 'ldap: step 2'); await next(); ok(/base DN/.test(await p.textContent('.fielderr')), 'ldap: base DN required');
  await f(p, 'xGLBaseDN').fill('dc=example, dc=org'); await f(p, 'xGLServerPort').fill('0x27d'); await f(p, 'gl.on').check(); await f(p, 'xGLUserLogin').fill(' uid '); await next();
  await next(); await f(p, 'xGLGroup1Priv.role').selectOption('499'); ok(!(await f(p, 'xGLGroup1Priv.b2').isChecked()) && await f(p, 'xGLGroup1Priv.b0').isChecked(), 'ldap: the role sets the boxes');
  for (let i = 0; i < 4; i++) await next();
  await apply(p).click(); await until(p, () => location.hash === '#/ldapsummary', undefined, 20000).catch(async (e) => { console.log((await sets(p)).slice(k0), errors); throw e; });
  eq((await sets(p)).slice(k0).join('\n'), ['xGLServer:ldap.example.org', 'xGLSearchFilter:', 'xGLGroup1Name:cn%5C%3Dadmins%5C%2Cdc%5C%3Dexample%5C%2Cdc%5C%3Dorg', 'xGLGroup2Name:', 'xGLGroup3Name:', 'xGLGroup4Name:', 'xGLGroup5Name:',
    'LDAPEnableMode:3,xGLNameSearchEnabled:1,xGLBaseDN:dc%5C%3Dexample%5C%2C%20dc%5C%3Dorg,xGLUserLogin:uid,xGLGroupMem:,xGLBindDN:,xGLBindPwd:demo-secret,xGLCertValidationEnabled:0,xGLGroup1Priv:499,xGLGroup2Priv:0,xGLGroup3Priv:0,xGLGroup4Priv:0,xGLGroup5Priv:0,xGLServerPort:637'].join('\n'), 'ldap: requests');
  await post(p, 'reset'); await go(p, 'ldapmgmt'); const k1 = (await sets(p)).length;
  await f(p, 'xGLCertValidationEnabled').uncheck(); await next(); await f(p, 'xGLBaseDN').fill('dc=x'); await next(); await next(); await f(p, 'xGLGroup1Priv.role').selectOption('0');
  for (let i = 0; i < 4; i++) await next(); await apply(p).click(); ok(/give access/.test(await outcome(p, 'err')), 'ldap: a group with a privilege'); eq((await sets(p)).length, k1, 'ldap: not sent'); await post(p, 'reset'); }
// Active Directory wizard: the schema chooses the last steps; Finish sends one request in Dell's order, the domains not escaped
{ await go(p, 'admgmt'); const k0 = (await sets(p)).length; const next = () => p.click('#content .buttons button.main'); const step = () => p.textContent('#content p.step');
  await next(); ok(/CA certificate/.test(await outcome(p, 'err')), 'ad: validation needs a CA certificate'); await f(p, 'ADCertValidationEnabled').uncheck(); await next();
  ok(/Step 2/.test(await step()), 'ad: step 2'); eq(await f(p, 'ad.domains').inputValue(), 'example.org\nexample.net', 'ad: the domains, one per line');
  await f(p, 'ad.domains').fill('example.org\na b'); await next(); ok(/without spaces/.test(await p.textContent('.fielderr')), 'ad: a domain without spaces');
  await f(p, 'ad.domains').fill('example.org\nx:y.example'); await f(p, 'ADTimeOut').fill('10'); await next(); ok(/15 to 300/.test(await p.textContent('.fielderr')), 'ad: timeout');
  await f(p, 'ADTimeOut').fill('90'); await f(p, 'ADDomainServer').fill('127.0.0.1'); await next(); ok(/host name/.test(await p.textContent('.fielderr')), 'ad: not a loopback controller');
  await f(p, 'ADDomainServer').fill(''); await next(); ok(/at least one domain controller/.test(await outcome(p, 'err')), 'ad: a controller is needed');
  await f(p, 'ADDomainServer').fill('dc1.example.org'); await f(p, 'ADDomainServer2').fill('2001:db8::5'); await next(); ok(/Step 3/.test(await step()), 'ad: step 3');
  await f(p, 'ADExtendedSchemaEnabled').nth(0).check(); await next(); ok(/extended/.test(await step()) && await apply(p).count() === 1, 'ad: extended schema, last step');
  await apply(p).click(); ok(/iDRAC name/.test(await p.textContent('.fielderr')), 'ad: iDRAC name needed'); eq((await sets(p)).length, k0, 'ad: not sent');
  await p.click('#content .buttons button:text-is("Back")'); await f(p, 'ADExtendedSchemaEnabled').nth(1).check(); await next(); ok(/4a/.test(await step()), 'ad: standard schema');
  await f(p, 'ADGlobalCatalogDomain').fill('gc.example.org'); await next(); await next(); await f(p, 'ADGroup2Name').fill('ops'); await next(); ok(/domain of role group 2/.test(await outcome(p, 'err')), 'ad: a group needs its domain');
  await f(p, 'ADGroup2Domain').fill('example.org'); await f(p, 'ADGroup2Priv.role').selectOption('499'); await next(); await next(); await next();
  await apply(p).click(); await until(p, () => location.hash === '#/adsummary', undefined, 20000).catch(async (e) => { console.log((await sets(p)).slice(k0), errors); throw e; });
  const d = ['example.org', 'x%3Ay.example', ...Array(38).fill('')].map((y, i) => `ADUserDomain${i + 1}:${y}`).join();
  eq((await sets(p)).slice(k0).join('\n'), `LDAPEnableMode:2,SSOEnabled:1,ADExtendedSchemaEnabled:2,${d},ADTimeOut:90,ADDomainServer:dc1.example.org,ADDomainServer2:2001%5C%3Adb8%5C%3A%5C%3A5,ADDomainServer3:,`
    + 'ADCertValidationEnabled:0,ad_certificate:,ADDracName:,ADDracDomain:,ADGlobalCatalogDomain:gc.example.org,ADGlobalCatalogDomain2:,ADGlobalCatalogDomain3:,ADGroup1Name:admins,ADGroup1Domain:example.org,ADGroup1Priv:511,'
    + 'ADGroup2Name:ops,ADGroup2Domain:example.org,ADGroup2Priv:499,ADGroup3Name:,ADGroup3Domain:,ADGroup3Priv:9,' + [4, 5].map((i) => `ADGroup${i}Name:,ADGroup${i}Domain:,ADGroup${i}Priv:0`).join() + ','
    + 'cfgADDcSRVLookupEnable:,cfgADDcSRVLookupbyUserdomain:,cfgADDcSRVLookupDomainName:,cfgADGcSRVLookupEnable:,cfgADRootDomain:,cfgADDcSRVLookupEnable:0,cfgADDcSRVLookupbyUserdomain:0,cfgADGcSRVLookupEnable:0', 'ad: request');
  // no global catalog: a confirmation, as there
  await post(p, 'reset'); await go(p, 'admgmt'); await f(p, 'ADCertValidationEnabled').uncheck(); await next(); await next(); await next(); for (let i = 0; i < 5; i++) await next();
  await apply(p).click(); await until(p, () => document.querySelector('dialog[open]')); ok(/global catalog/.test(await p.textContent('dialog[open]')), 'ad: no global catalog asks'); await p.click('dialog[open] button.grey');
  await post(p, 'reset'); }
// directory tests: escape() for Active Directory, ( ) encoded for LDAP; results and log shown; Save as asks textdata
{ const seen = async () => JSON.parse(await post(p, 'seen')).seen.map((x) => x[1]);
  await go(p, 'adtest'); ok(await p.locator('[data-act=save]').isDisabled(), 'ad test: nothing to save yet'); await p.click('[data-act=test]'); ok(/Enter a value/.test(await p.textContent('.fielderr')), 'ad test: user needed');
  await f(p, 'dt.user').fill('dom\\u ser'); await f(p, 'dt.pw').fill('p@w(1)'); await p.click('[data-act=test]'); ok(/without spaces/.test(await p.textContent('.fielderr')), 'ad test: no space');
  await f(p, 'dt.user').fill('dom\\user'); await p.click('[data-act=test]'); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'addiag(dom%5C%5Cuser,p@w%281%29,0)', 'ad test: request');
  const x = await p.textContent('#content'); ok(/Ping directory server\s*Passed/.test(x) && /directory servers\s*Not applicable/.test(x) && /global catalogs\s*Not run/.test(x) && /Initiating/.test(x), 'ad test: results and log');
  eq(await f(p, 'dt.user').inputValue(), 'dom\\user', 'ad test: user kept');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=save]')]); eq(dl.suggestedFilename(), 'adtest.txt', 'ad test: report'); await outcome(p, 'ok');
  ok((await seen()).includes('/textdata?set=addiag(dom%5C%5Cuser,p%40w(1),1)'), 'ad test: Save as request');
  await go(p, 'ldaptest'); await f(p, 'dt.user').fill('uid=a b'); await f(p, 'dt.pw').fill('x(y)'); await p.click('[data-act=test]'); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'addiag(uid%3Da%20b,x%28y%29,0)', 'ldap test: request');
  ok((await p.textContent('pre.testlog')).includes('(uid=demo) *'), 'ldap test: log as the original shows it');
  const [dl2] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=save]')]); eq(dl2.suggestedFilename(), 'ldaptest.txt', 'ldap test: report'); ok((await seen()).includes('/textdata?set=addiag(uid%3Da%20b,x(y),2)'), 'ldap test: Save as request'); }
// uploads: the hidden fields of the original form, then the file; a refusal code becomes a text
{ const ups = async () => JSON.parse(await post(p, 'seen')).seen.map((x) => x[1]).filter((x) => x.startsWith('/upload/'));
  const pem = { name: 'c.pem', mimeType: 'application/x-pem-file', buffer: Buffer.from('-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n') };
  await go(p, 'usercert/2'); await apply(p).click(); ok(/Choose a file/.test(await p.textContent('.fielderr')), 'user certificate: a file is needed');
  await f(p, 'up.file').setInputFiles(pem); await apply(p).click(); ok(/Upload complete/.test(await outcome(p, 'ok')), 'user certificate: sent'); eq((await ups()).at(-1), '/upload/upload caller,pageCode,pageId,pageName,index,userId,userCertificate', 'user certificate: parts');
  await go(p, 'userca/2'); await f(p, 'up.file').setInputFiles({ ...pem, buffer: Buffer.from('not a certificate') }); await apply(p).click(); ok(/could not be read as a certificate/.test(await outcome(p, 'err')), 'CA certificate: the refusal');
  await go(p, 'sslupload'); await f(p, 'up.file').setInputFiles(pem); await apply(p).click(); await outcome(p, 'ok'); eq((await ups()).at(-1), '/upload/upload caller,pageCode,pageId,pageName,index,serverSSLCertificate,CertType', 'server certificate: parts');
  eq((await sets(p)).at(-1), '', 'server certificate: then the empty set');
  await go(p, 'sshupload/2'); await apply(p).click(); ok(/paste a key/.test(await outcome(p, 'err')), 'ssh keys: something is needed'); ok(await f(p, 'sk.text1').isDisabled(), 'ssh keys: text off for a file');
  await f(p, 'sk.mode2').nth(1).check(); await f(p, 'sk.text2').fill('ssh-ed25519 AAAA qa'); await apply(p).click(); await outcome(p, 'ok');
  eq((await ups()).at(-1), `/upload/sshkey_upload caller,pageCode,pageId,pageName,index,userId,${[1, 2, 3, 4].map((i) => `action${i},file_usersshkey${i},text_usersshkey${i}`).join()}`, 'ssh keys: parts');
  await go(p, 'ldapmgmt'); await f(p, 'gl.cafile').setInputFiles(pem); await p.click('[data-act=upca]'); await outcome(p, 'ok'); eq((await ups()).at(-1), '/upload/upload serverADCACertificate', 'LDAP CA certificate: the file alone'); }
// users: Dell's form, posted to /chuser
const posts = async (p) => JSON.parse(await post(p, 'seen')).seen.map((x) => x[1]).filter((x) => x.startsWith('/chuser '));
await go(p, 'useredit/3'); ok(await f(p, 'u.pw').isDisabled() && await f(p, 'u.chpw').isEnabled(), 'password: only when asked');
await f(p, 'u.p4').uncheck(); eq(await f(p, 'u.role').inputValue(), '', 'custom role'); await f(p, 'u.p4').check(); eq(await f(p, 'u.role').inputValue(), '499', 'operator again'); await f(p, 'u.role').selectOption('1'); ok(!(await f(p, 'u.p4').isChecked()) && await f(p, 'u.p0').isChecked(), 'the role sets the boxes');
await f(p, 'u.name').fill('demo'); await apply(p).click(); ok(/Another user/.test(await p.textContent('.fielderr')), 'unique name'); eq((await posts(p)).length, 0, 'not sent');
await f(p, 'u.name').fill(' op (s),x '); await f(p, 'u.chpw').check(); await f(p, 'u.pw').fill('a b'); await f(p, 'u.pw2').fill('a c'); await apply(p).click(); ok(/differ/.test(await p.textContent('.fielderr')), 'passwords differ');
await f(p, 'u.pw2').fill('a b'); await apply(p).click(); await outcome(p, 'ok'); eq((await posts(p)).at(-1), '/chuser user=(3,1,op@020@028s@029@02cx,1,a@020b,3,3,1)', 'chuser'); eq(await f(p, 'u.name').inputValue(), 'op (s),x', 'name read back');
await go(p, 'useredit/4'); ok(await f(p, 'u.chpw').isDisabled() && await f(p, 'u.pw').isEnabled(), 'new user: password'); await f(p, 'u.name').fill('new'); await f(p, 'u.enabled').check(); await apply(p).click(); ok(/twice/.test(await p.textContent('.fielderr')), 'password needed');
await f(p, 'u.p0').uncheck(); await f(p, 'u.pw').fill('x'); await f(p, 'u.pw2').fill('x'); await apply(p).click(); await outcome(p, 'ok'); eq((await posts(p)).at(-1), '/chuser user=(4,1,new,000000000,x,15,15,0)', 'no privilege');
await post(p, 'reset'); await go(p, 'sysSummary'); await p.click('[data-act=power]'); await yes(p); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'pwState:0', 'quick launch: off');
await p.click('[data-act=reset]'); await yes(p); await until(p, () => document.querySelector('#user')); ok(/restarting/.test(await p.textContent('.msg')), 'reset: logged out'); eq((await sets(p)).at(-1), 'iDracReset:1', 'reset sent');
await p.context().close(); p = await open(); await post(p, 'reset');
// language switch with edits, search landing
await again(p, 'soladv'); await f(p, 'serialOverLanAccInt').fill('0'); await f(p, 'serialOverLanAccInt').blur(); await f(p, 'serialOverLanSendThsh').fill('99'); const k2 = (await sets(p)).length;
for (const c of ['fr', 'en']) { await p.selectOption('.langsel', c); await ready(p); eq(`${await f(p, 'serialOverLanAccInt').inputValue()} ${await f(p, 'serialOverLanSendThsh').inputValue()}`, '0 99', `${c}: edits kept`); ok(await apply(p).isEnabled(), `${c}: Apply on`); }
await f(p, 'serialOverLanAccInt').fill('55'); await apply(p).click(); await outcome(p, 'ok'); eq((await sets(p)).at(-1), 'serialOverLanAccInt:55,serialOverLanSendThsh:99', 'after the switch'); eq((await sets(p)).length, k2 + 1, 'one request');
await p.selectOption('.langsel', 'fr'); await ready(p); ok((await p.locator('.outcome').textContent()).length > 3 && !(await p.locator('.outcome').textContent()).includes('Saved.'), 'result in French'); await shot(p, 'saved-fr'); await p.selectOption('.langsel', 'en'); await ready(p);
await go(p, 'sysinfo'); await p.fill('[role=combobox], #search, input[type=search]', 'Telnet timeout').catch(() => ok(false, 'search box')); await p.waitForTimeout(400); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await ready(p); await p.waitForTimeout(400);
ok((await p.evaluate(() => location.hash)).includes('services') && await p.evaluate(() => document.activeElement.closest('#content') !== null), 'search lands on the field'); 
// leaving during a save: the answer is not lost
await go(p, 'soladv'); await f(p, 'serialOverLanAccInt').fill('56'); await post(p, 'set-slow-700'); await apply(p).click(); await p.waitForTimeout(100); await p.evaluate(() => { location.hash = '#/about'; }); await p.waitForTimeout(1600); ok((await sets(p)).at(-1).startsWith('serialOverLanAccInt:56,'), 'sent'); await again(p, 'soladv'); eq(await f(p, 'serialOverLanAccInt').inputValue(), '56', 'saved'); ok(await f(p, 'serialOverLanAccInt').isEnabled(), 'usable again');
// an out of step answer stops everything
await f(p, 'serialOverLanAccInt').fill('57'); await post(p, 'set-late'); await apply(p).click(); await p.waitForTimeout(600); const halted = await p.textContent('body'); ok(/step|Requests are stopped|Reload/.test(halted), 'out of step'); const k3 = JSON.parse(await post(p, 'seen')).seen.length; await p.evaluate(() => { location.hash = '#/sol'; }); await p.waitForTimeout(600); eq(JSON.parse(await post(p, 'seen')).seen.length, k3, 'nothing more'); await p.context().close();

// rights
const as = async (priv) => { p = await open(); await post(p, `data-user=${encodeURIComponent(`<user><name>demo</name><id>2</id><privileges>${priv}</privileges><enabled>1</enabled></user>`)}`); await p.context().close(); p = await open(); };
await as(1); for (const id of Object.keys(FORMS).filter((x) => F.rightOf(FORMS[x]) !== 0 && !PAGES[x].param && !PAGES[x].right)) { await go(p, id); eq(await apply(p).count(), 0, `${id}: no Apply without the right`); eq(await p.locator('#content [data-f]:not(:disabled)').count(), 0, `${id}: nothing to change without the right`); eq(await p.locator('#content [data-act]:not(:disabled)').count(), 0, `${id}: no action without the right`); } await shot(p, 'noright'); await p.context().close();
await as(1 + 8); await go(p, 'sel'); ok(await p.locator('[data-act=clear]').isEnabled(), 'clear logs: its own right'); await go(p, 'lpefdest'); ok(await p.locator('[data-act=test]').first().isDisabled(), 'test alerts: its own right'); await p.context().close();
await as(511 - 32); await go(p, 'vkvmconfig'); eq(await f(p, 'kvmEnabled').count(), 0, 'console settings hidden'); await f(p, 'vmFloppyEmul').click(); await apply(p).click(); await outcome(p, 'ok'); ok(/^kvmEnabled:1,kvmMaxSessions:\d,kvmPort:5900,/.test((await sets(p)).at(-1)), 'still sent'); await post(p, 'reset'); await p.context().close();
p = await open(); await post(p, 'data-ameaPresent=0'); await post(p, 'data-scEnabled=1'); await p.context().close(); p = await open(); await go(p, 'remotesyslog'); eq(await apply(p).count(), 0, 'syslog: no card'); await go(p, 'serial'); ok(await f(p, 'racSerialEnabled').isDisabled(), 'smart card: serial'); await go(p, 'services'); ok(await f(p, 'sshEnabled').isDisabled() && await f(p, 'racadmEnabled').isDisabled(), 'smart card: services'); await go(p, 'network'); ok(await f(p, 'ipmiLAN').isDisabled(), 'smart card: IPMI'); await post(p, 'reset'); await p.context().close(); p = await open();
// session that ends during a save
await go(p, 'soladv'); await f(p, 'serialOverLanAccInt').fill('58'); await post(p, 'expire'); await apply(p).click(); await until(p, () => document.querySelector('#user')); ok(true, 'login page'); errors.splice(0); await p.context().close();
// the firmware: upload, check of the image, writing, restart; a file that is not firmware; the standby one
{
  const fw = async (name, text) => { const g = await open(); await go(g, 'fwupdate'); await until(g, () => /2\.95 \(Build 02\)/.test(document.querySelector('#content dl')?.textContent));
    await g.setInputFiles('#fw-file', { name, mimeType: 'application/octet-stream', buffer: Buffer.concat([Buffer.from(text), Buffer.alloc(2 << 20)]) }); return g; };
  let g = await fw('idrac6-ng-2.95.02.d6', 'image'); ok(/2\.91/.test(await g.textContent('#content dl')), 'firmware: standby version');
  await g.click('.fwrow .btn.main'); await until(g, () => /2\.95 \(Build 03\)/.test(document.querySelector('.fwstep')?.textContent), 30000); ok(true, 'firmware: new version shown');
  ok(await g.isChecked('#fw-keep'), 'firmware: configuration kept by default'); g.once('dialog', (d) => d.accept());
  await g.click('.fwstep .btn.main'); await until(g, () => /restarts/.test(document.querySelector('.fwsay')?.textContent), 30000); ok(true, 'firmware: written, restart announced');
  const seen = JSON.parse(await post(g, 'seen')).seen.map((x) => x[1]);
  const want = ['/fwupload/fwupload.esp', '/data?set=fwUpdateState:2', '/data?set=fwUpdate:1', '/data?set=fwUpdateState:4', '/data/fwCancel'];
  ok(want.every((x, i) => seen.indexOf(x) > (i ? seen.indexOf(want[i - 1]) : -1)), `firmware: Dell's order: ${seen.filter((x) => /fw|set=/.test(x)).join(' ')}`);
  await g.context().close();
  g = await fw('firmimg.d6', 'not firmware'); await g.click('.fwrow .btn.main'); await until(g, () => /not an iDRAC6 firmware/.test(document.querySelector('.fwsay')?.textContent), 30000); ok(true, 'firmware: wrong file refused');
  ok(JSON.parse(await post(g, 'seen')).seen.map((x) => x[1]).slice(-3).includes('/data/fwCancel'), 'firmware: lock given back'); await g.context().close();
  g = await fw('photo.jpg', 'x'); await g.click('.fwrow .btn.main'); ok(/\.d6/.test(await g.textContent('.fwsay')), 'firmware: only a .d6 is sent');
  await g.click('text=Roll back to the standby firmware'); await until(g, () => /Standby version/.test(document.querySelector('.fwstep')?.textContent), 30000);
  g.once('dialog', (d) => d.accept()); await g.click('.fwstep .btn.main'); await until(g, () => /standby firmware; this session/.test(document.querySelector('.fwsay')?.textContent), 30000);
  ok(JSON.parse(await post(g, 'seen')).seen.some((x) => x[1] === '/data?set=fwRollback:1,fwUpdateState:4'), 'firmware: rollback as Dell sends it'); await g.context().close();
}
// narrow window
p = await open({ viewport: { width: 390, height: 800 } }); for (const id of Object.keys(FORMS)) { await go(p, route(id)); ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${id}: width`); } await go(p, 'services'); await f(p, 'webTimeout').fill('1'); await apply(p).click(); await shot(p, 'narrow'); await p.context().close();
p = await open(); await post(p, 'reset'); await p.context().close();
for (const e of new Set(errors.filter((x) => !/status of 404/.test(x) && !(SHOTS && /inline style/.test(x))))) ok(false, e); await b.close();
console.log(`sets: ${n - bad}/${n} checks`); process.exit(bad ? 1 : 0);
