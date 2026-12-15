// The demo's iDRAC: answers the requests of api.js in the browser, from demo.json, as webui/tools/serve.py --fixtures
// does. Nothing leaves the page. Writes change the answers in memory only: a reload starts again from the file.
// build_demo.py makes api.js call demoFetch() instead of fetch(); the firmware build never sees this file.

let data = null;
const load = () => (data ??= fetch(new URL('../demo.json', import.meta.url), { cache: 'no-store' }).then((r) => {
  if (!r.ok) throw new Error(`demo.json: ${r.status}`);
  return r.json();
}).then((d) => (data = d)));

const hex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const esc = (v) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unq = (v) => { try { return decodeURIComponent(v); } catch { return v; } };
const reply = (text, status = 200, type = 'text/xml') => new Response(text, { status, headers: { 'Content-Type': type } });
const OK = '<root><status>ok</status></root>';
const result = (code, url = '') => `<?xml version="1.0" encoding="UTF-8"?> <root> <status>ok</status> <authResult>${code}</authResult> <forwardUrl>${url}</forwardUrl> </root>`;

// The session of this tab: api.js keeps its tokens in sessionStorage, so a reload stays logged in.
const who = () => { try { return sessionStorage.getItem('demo.user') || ''; } catch { return ''; } };
const keepWho = (u) => { try { if (u) sessionStorage.setItem('demo.user', u); else sessionStorage.removeItem('demo.user'); } catch { /* private mode */ } };

function login(body) {
  const q = new URLSearchParams(body), u = q.get('user') || '', p = q.get('password') || '';
  if (u === 'full') return reply(result(5));
  if (!((u === 'demo' && p === 'demo') || (u === 'reader' && p === 'reader'))) return reply(result(1));
  keepWho(u);
  return reply(result(0, `index.html?ST1=${hex()},ST2=${hex()}`));
}

// As serve.py: demo's line of the list of users; reader (Login only) has no line.
function rights() {
  const u = who();
  if (!u) return 0;
  if (u === 'reader') return 1;
  const m = new RegExp(`<user><name>${u}</name>[\\s\\S]*?<privileges>(\\d+)</privileges>`).exec(data.user || '');
  return m ? Number(m[1]) : 0;
}
const CANS = ['LOGIN', 'CFG_IDRAC', 'CFG_USER', 'CLEAR_LOGS', 'EXE_CMDS', 'VKVM', 'VMEDIA', 'TEST_ALERT', 'EXE_DIAGS'];
const dellIndex = (r) => '<html><head><script type="text/javascript">\n' + CANS.map((k) => `\tvar CAN_${k.padEnd(14)}= false;\n`).join('') +
  CANS.map((k, i) => (r & (1 << i) ? `\t CAN_${k.padEnd(11)}= true; \n` : '\t \n')).join('') + '</script></head></html>\n';

function get(names) {
  names = names.filter((n, i) => n !== 'user' || i === 0); // as the real one
  if (names.includes('fwProgress') && fw.progress !== null) { // the writing, simulated: 25 % a reading, then the "restart"
    fw.progress = Math.min(100, fw.progress + 25);
    data.fwProgress = `<fwProgress>${fw.progress}</fwProgress>\n`; data.firmwareIntStatus = `<firmwareIntStatus>${fw.progress === 100 ? 7 : 6}</firmwareIntStatus>\n`;
    if (fw.progress === 100) { fw.progress = null; data.fwUpdateState = '<fwUpdateState>0</fwUpdateState>\n'; }
  }
  const out = names.map((n) => data[n.replace(/\[\w+ \d+\]/, '')] ?? data[n.replace(/[([].*/, '')] ?? '').join('');
  return `<root>${out}<status>ok</status>\n</root>\n`;
}

// The firmware page: nothing is written; the demo keeps its version.
const fw = { progress: null, image: null };
function set(q) {
  if (q.startsWith('fwRollback:')) return '<root><firmwareRollBackStatus>1</firmwareRollBackStatus>\n<status>ok</status></root>';
  if (q === 'fwUpdateState:4') fw.progress = 0;
  if (q.startsWith('fwUpdate:')) return '<root><firmwareUpdateStatus>1</firmwareUpdateStatus>\n<status>ok</status></root>';
  if (q === 'fwUpdateState:2' && fw.image) data.spfwInfo = `<spfwInfo>${fw.image}</spfwInfo>\n<spfwVer>2.95 (Build 02)</spfwVer>\n`;
  if (q.startsWith('sendmail(')) return '<root><testStatus>1</testStatus><status>ok</status></root>';
  let m;
  if ((m = /^killSession\((\d+)\)$/.exec(q))) {
    data.activeSessions = data.activeSessions.replace(new RegExp(`<session><sessionId>${m[1]}</sessionId>[\\s\\S]*?</session>`), '');
    return OK;
  }
  if ((m = /^PutWorkNotes\((.*)\)$/.exec(q))) {
    const note = unq(m[1]).replace(/@0([0-9a-f]{2})/g, (_, x) => String.fromCharCode(parseInt(x, 16))).replace(/\\\\/g, '\\');
    data.GetWorkNotes = data.GetWorkNotes.replace('</workNoteEntries>', `<workNoteEntry><wntimestamp>${new Date().toISOString().slice(0, 19)}Z</wntimestamp>\n<worknote>${esc(note)}</worknote>\n</workNoteEntry></workNoteEntries>`);
    return OK;
  }
  if (q === '') return '<root><status>ok</status>\n</root>';
  if (q.startsWith('addiag(')) {
    const run = [['DcSRVLookupEnable', '0'], ['GcSRVLookupEnable', '1'], ['adSSOKeytabExists', ''], ['adPingServer', 'Passed'], ['adDirServerDNS', 'Failed'],
      ['adDNSLookupDC', ''], ['adDNSLookupGC', ''], ['adConnDC1', 'Not Run'], ['adConnDC4', ''], ['adConnGC4', ''], ['adConnGC1SSL', 'Not Configured'],
      ['adCertValidation', 'Not Applicable'], ['adUserAuthentication', 'Disabled'], ['adDRACDevObjExists', 'Not Run'],
      ['adTestLog', '10:00:00  Initiating Directory Services Settings Diagnostics:\n10:00:01  Demo: no directory server is contacted.\n']];
    return `<root>${run.map(([n, v]) => `<${n}>${v}</${n}>\n`).join('')}<status>ok</status>\n</root>`;
  }
  if (/^sendSNMPtrap\(\d\)$/.test(q)) return '<root><testStatus>1</testStatus>\n<status>ok</status>\n</root>';
  if (/^vfkPart\w+:\d+,$/.test(q)) return OK;
  if (q === 'clearSEL:1' || q === 'clearRACLog:1') {
    const n = q === 'clearSEL:1' ? 'eventLogEntries' : 'racLogEntries';
    data[n] = `<${n}></${n}>`;
    return OK;
  }
  if (q.startsWith('setAllPEF')) {
    const [, g, rest] = /^setAllPEFalerts:(\d),setPEF\((.*)\)$/.exec(q);
    const tr = rest.split(',');
    let x = data.getPEF.replace(/(<PEFglobal>)\d/, `$1${g}`);
    for (let i = 0; i + 2 < tr.length; i += 3) {
      x = x.replace(new RegExp(`(<PEFNumber>${tr[i]}</PEFNumber>[\\s\\S]*?<PEFAction>)\\d+(</PEFAction>\\s*<PEFAlert>)\\d`), `$1${tr[i + 1]}$2${tr[i + 2]}`);
    }
    data.getPEF = x;
    return OK;
  }
  for (const p of q.split(',').filter(Boolean)) {
    const at = p.indexOf(':'), n = p.slice(0, at);
    let v = unq(p.slice(at + 1)).replace(/\\(.)/g, '$1');
    if (n === 'ad_certificate') continue; // the real one ignores it too
    if (n === 'psRedundancyPolicySet') { data.psRedundancyPolicy = data.psRedundancyPolicy.replace(/(<redundancyPolicy>)\d+/, `$1${v}`); continue; }
    // The demo has no server to switch: on, off, and the others leave it on (it "restarted"); graceful shutdown ends off.
    if (n === 'pwState') v = v === '0' || v === '5' ? '0' : '1';
    // Nothing restarts: the next login finds the same fictitious iDRAC.
    if (n === 'iDracReset' || n === 'resetEntity') continue;
    const el = `<${n}>${esc(v)}</${n}>\n`;
    data[n] = el;
    if (n.startsWith('pb')) data.budgetpowerdata = data.budgetpowerdata.replace(new RegExp(`<${n}>[^<]*</${n}>\\n?`), el);
  }
  return OK;
}

const AT = '(?:[^\\s,()@&=:?#+;<>{}|`]|@0[0-9a-f]{2})';
const CHUSER = new RegExp(`^user=\\(([2-9]|1[0-6]),([01]),(${AT}{1,200}),(\\d{1,3}|000000000),(${AT}{0,200}),(2|3|4|15),(2|3|4|15),([01])\\)$`);
function chuser(body) {
  const m = CHUSER.exec(body);
  if (!m) return reply('<root><status>error</status><message>refused</message></root>');
  const [, i, en, raw, priv, , lan, ser, sol] = m;
  const name = raw.replace(/@0([0-9a-f]{2})/g, (_, x) => String.fromCharCode(parseInt(x, 16))).replace(/\\\\/g, '\\');
  const x = [['name', esc(name)], ['id', i], ['privileges', String(Number(priv))], ['enabled', en], ['lanPriv', lan], ['serialPriv', ser], ['solEnabled', sol]]
    .map(([k, v]) => `<${k}>${v}</${k}>\n`).join('');
  data.user = data.user.replace(new RegExp(`<user><name>[^<]*</name>\\s*<id>${i}</id>[\\s\\S]*?</user>`), () => `<user>${x}</user>`);
  return reply('<?xml version="1.0" encoding="UTF-8"?><root><status>ok</status>\n</root>');
}

// fetch() as api.js calls it: (path, { method, headers, body }).
export async function demoFetch(path, { method = 'GET', headers = {}, body } = {}) {
  await load();
  await new Promise((ok) => setTimeout(ok, 60 + Math.random() * 120)); // a little of the real one's slowness
  const [p, query = ''] = path.split(/\?(.*)/s);
  if (method === 'POST' && p === '/data/login') return login(body);
  if (p === '/data/logout') { keepWho(''); return reply('', 200, 'text/html'); }
  const st2 = !!headers.ST2 && !!who();
  if (p === '/index.html') return reply(dellIndex(rights()), 200, 'text/html');
  if (p === '/title.html') return reply(`var Username = "${encodeURIComponent(who())}";`, 200, 'text/html');
  if (!st2) return reply('', 401);
  if (p.startsWith('/viewer.jnlp(')) {
    return reply(`<?xml version="1.0" encoding="UTF-8"?><jnlp><application-desc main-class="x"><argument>user=${hex()}</argument><argument>passwd=${hex()}</argument></application-desc></jnlp>`, 200, 'application/x-java-jnlp-file');
  }
  if (p === '/bindata') return reply('-----BEGIN CERTIFICATE REQUEST-----\nMIIBdemo\n-----END CERTIFICATE REQUEST-----\n', 200, 'application/octet-stream');
  if (p === '/textdata') return reply('Test Results\n\nDemo: no directory server is contacted.\n', 200, 'text/plain');
  if (p === '/data/fwCancel') { fw.image = null; data.fwUpdateState = '<fwUpdateState>0</fwUpdateState>\n'; return reply('<root><status>ok</status></root>'); }
  if (p === '/fwupload/fwupload.esp') {
    const f = body instanceof FormData ? body.get('firmwareUpdate') : null;
    if (f) fw.image = f.size > 50e6 ? '1' : '0'; // a .d6 of the right size is "accepted"
    return reply(`<root>${f ? `<receivedBytes>${f.size}</receivedBytes>\n` : ''}<status>ok</status>\n</root>`);
  }
  if (p.startsWith('/upload/')) return reply('  <root><receivedBytes>100</receivedBytes>\n<status>ok</status>\n  </root>');
  if (p === '/chuser') return chuser(body);
  if (p === '/data' && query.startsWith('set=')) return reply(set(query.slice(4)));
  if (p === '/data' && query.startsWith('get=')) {
    const q = unq(query.slice(4));
    if (q.startsWith('consolepreview')) return reply(get([]));
    return reply(get(q.split(/,(?![^([]*[)\]])/)));
  }
  return reply('', 404, 'text/plain');
}
