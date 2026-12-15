// The only file that talks to the iDRAC: login, get, set, logout, log export, preview picture.
// send() refuses everything that is not listed there. A set only holds the names of forms.js.
//
// - One request at a time, in order: Dell's server does not stand parallel ones.
// - /data?get is always a POST with an empty body. A GET there shifts the answers of every session.
// - An answer that does not contain the first name asked for means such a shift: everything stops.

import { parseAnswer, BadAnswer } from './xml.js';
import { WRITABLE } from './forms.js';
import { demoFetch } from './backend.js';

export class ApiError extends Error {
  constructor(code, detail = '') { super(code + (detail ? `: ${detail}` : '')); this.code = code; this.detail = detail; }
}

const NAME = '[A-Za-z]\\w{0,47}';
const ARG = '(?:\\([\\w.:]{0,64}\\))?';
const ONE = new RegExp(`^${NAME}${ARG}$`);
const PREVIEW = /^\/data\?get=consolepreview\[(auto|manual) \d{13}\]$/;
const GET = new RegExp(`^/data\\?get=${NAME}${ARG}(,${NAME}${ARG})*$`);
// Escaped by forms.js. The last two are the only special forms: power cap off, platform events.
const PAIR = /^([A-Za-z]\w{0,47}):[\w.~!*'()%-]*$/;
const PEF = /^setAllPEFalerts:[01],setPEF\(\d{1,3},[0248],[01](,\d{1,3},[0248],[01])*\)$/;
// The other requests that are not name:value pairs, each as narrow as the original page makes it. Their name is in forms.js too.
const V = "[\\w.~!*'()%-]{0,700}";
const SPECIAL = [
  /^(killSession)\(\d{1,10}\)$/, /^(sendSNMPtrap)\([1-8]\)$/, new RegExp(`^(sendmail)\\(${V},${V},iDRAC%20Test%20Email%20Message\\)$`),
  /^(PutWorkNotes)\((?:[\w.~!*'-]|%[0-9A-F]{2}){1,450}\)$/, /^(vfkPart(?:Detach|ReadOnly|ReadWrite|Attach)):\d{1,10},$/,
  // the directory tests: escape() (Active Directory) or encodeURIComponent with ( ) encoded (LDAP)
  /^(addiag)\((?:[\w.~!*'@+/-]|%[0-9A-F]{2}){1,1600},(?:[\w.~!*'@+/-]|%[0-9A-F]{2}){1,1600},0\)$/,
];
const special = (q) => SPECIAL.some((r) => { const m = r.exec(q); return !!m && WRITABLE.has(m[1]); });
// Names that are only sent in those forms, never as an ordinary pair.
const ONLY = new Set(['killSession', 'sendSNMPtrap', 'sendmail', 'PutWorkNotes', 'vfkPartDetach', 'vfkPartReadOnly', 'vfkPartReadWrite', 'vfkPartAttach', 'addiag']);
// Names that are only sent empty: the certificate shown by the Active Directory page, which its request carries without a value.
const EMPTY = new Set(['ad_certificate']);
export const settable = (q) => q === 'pbtEnabled:0,' || PEF.test(q) || special(q) || (q !== '' && q.split(',').every((x) => { const m = PAIR.exec(x); return !!m && WRITABLE.has(m[1]) && !ONLY.has(m[1]) && (!EMPTY.has(m[1]) || x === `${m[1]}:`); }));
// The page of a user posts its form to /chuser: name and password escaped by escapeStr (forms.js atEsc), not percent-encoded.
const AT = '(?:[^\\s,()@&=:?#+;<>{}|`]|@0[0-9a-f]{2})';
export const CHUSER = new RegExp(`^user=\\(([2-9]|1[0-6]),[01],${AT}{1,200},(\\d{1,3}|000000000),${AT}{0,200},(2|3|4|15),(2|3|4|15),[01]\\)$`);
// The certificate signing request: a GET whose answer is the file (get_gencsr.html), values as forms.js csr makes them.
const CE = "(?:[\\w.~!*'-]|%[0-9A-F]{2})";
export const CSR = new RegExp(`^/bindata\\?set=serverCSR\\(${CE}{1,800},${CE}{1,800},${CE}{1,800},${CE}{1,800},${CE}{1,800},[A-Za-z]{2},${CE}{0,800}\\)$`);
// The report of a directory test (Save as): user and password percent-encoded, 1 Active Directory, 2 LDAP.
const TE = "(?:[\\w.~!*'()-]|%[0-9A-F]{2})";
export const TEXTDIAG = new RegExp(`^/textdata\\?set=addiag\\(${TE}{1,1600},${TE}{1,1600},[12]\\)$`);
// Uploads: the multipart forms of the original upload pages, to their two scripts, the session token in the address. Only these
// parts, in this order of kinds; never firmwareUpdate (the firmware stays on the original page). Files at most 1 MB.
export const UPLOAD = /^\/upload\/(upload|sshkey_upload)\.esp\?ST1=\w{8,64}$/;
const UP_HIDDEN = ['caller', 'pageCode', 'pageId', 'pageName', 'index'];
export const UPLOAD_PARTS = {
  upload: [[...UP_HIDDEN, 'userId'], ['userCertificate', 'userCACertificate', 'serverSSLCertificate', 'serverADCACertificate', 'krbKeytab'], ['CertType']],
  sshkey_upload: [[...UP_HIDDEN, 'userId'], [1, 2, 3, 4].flatMap((i) => [`action${i}`, `file_usersshkey${i}`, `text_usersshkey${i}`])],
};
const FILE_PART = /^(userCertificate|userCACertificate|serverSSLCertificate|serverADCACertificate|krbKeytab|file_usersshkey[1-4])$/;
export const uploadable = (script, parts) => {
  const kinds = UPLOAD_PARTS[script]; if (!kinds || !parts.length || parts.length > 20) return false;
  let at = 0, files = 0;
  for (const [n, v] of parts) {
    while (at < kinds.length && !kinds[at].includes(n)) at++;
    if (at === kinds.length) return false;
    if (FILE_PART.test(n)) { if (!(v instanceof Blob) || v.size > 1 << 20) return false; files++; } else if (typeof v !== 'string' || v.length > 8192 || !/^[\x20-\x7e\r\n]*$/.test(v)) return false;
  }
  return files > 0;
};
// The firmware: Dell's fwupdate.html posts the image as one part, firmwareUpdate, to its own script. The empty POST without a
// token that page sends before a rollback is not sent: the iDRAC answers it with a redirect to its login page, which Dell's
// page ignores. /data/fwCancel gives the update lock back.
export const FWUPLOAD = /^\/fwupload\/fwupload\.esp\?ST1=\w{8,64}$/;
export const fwImage = (body) => body instanceof FormData && [...body.keys()].join() === 'firmwareUpdate' && body.get('firmwareUpdate') instanceof Blob
  && body.get('firmwareUpdate').size > 0 && body.get('firmwareUpdate').size <= 64 << 20;
export const CSV = { sel: 'csvdata/eventLogEntriesCSV.csv', rac: 'csvdata/racLogEntriesCSV.csv' };
export const PREVIEW_IMAGE = 'capconsole/scapture0.png';
// Dell's frame page (ESP): it writes the privileges of the session into its script, CAN_LOGIN ... from session[...]; Dell's pages
// read them there (top.CAN_CFG_IDRAC). Read as text, never shown. Bits as Dell's userpriv.jsesp.
export const RIGHTS = /^\/index\.html\?ST1=\w{8,64}$/;
// Single sign-on is the iDRAC's (firmware/build.py sso): Dell's frame hands the session over with #/sso?ST1=..&ST2=.. like its
// console links. The user name is then read from Dell's title.html (`var Username`, percent-encoded), as text, never shown as HTML.
export const TITLE = /^\/title\.html\?ST1=\w{8,64}$/;
export const userOf = (text) => {
  const m = /var Username = "([\w%.@\\-]{1,200})";/.exec(text); if (!m) return null;
  try { const u = decodeURIComponent(m[1]); return /^[\x21-\x7e]{1,128}$/.test(u) ? u : null; } catch { return null; }
};
const CAN = { LOGIN: 1, CFG_IDRAC: 2, CFG_USER: 4, CLEAR_LOGS: 8, EXE_CMDS: 16, VKVM: 32, VMEDIA: 64, TEST_ALERT: 128, EXE_DIAGS: 256 };
export const rightsOf = (text) => {
  if (!/var CAN_LOGIN\s*=\s*false;/.test(text) || !/var CAN_EXE_DIAGS\s*=\s*false;/.test(text)) return null;
  return Object.entries(CAN).reduce((n, [k, bit]) => (new RegExp(`^\\s*CAN_${k}\\s*=\\s*true;`, 'm').test(text) ? n | bit : n), 0);
};
// The start file of Dell's Java console: one-time tokens for the console server, as the original pages ask for it.
export const JNLP = /^\/viewer\.jnlp\([\w.:-]{1,64}@0@\w{1,32}@\d{13}@ST1=\w{8,64}\)$/;

// Elements a name answers with, when not an element of that name.
const SENSORS = ['sensortype', 'powerOn', 'thresholdSensorList', 'discreteSensorList', 'psSensorList', 'remsSensorList', 'sensorid'];
const ANSWERS = {
  batteries: SENSORS, fans: SENSORS, fansRedundancy: SENSORS, intrusion: SENSORS, powerSupplies: SENSORS, psRedundancy: SENSORS,
  removableStorage: SENSORS, rmvsRedundancy: SENSORS, temperatures: SENSORS, voltages: SENSORS, systemLevel: SENSORS,
  psRedundancyPolicy: ['redundancyCapability', 'redundancyPolicy'], vfkListSDInfoDell: ['vfkListSDInfo'], getPEF: ['pefdata'],
  vfkListPartition: ['vfkListPartition', 'vfkLibStatus'], GetWorkNotes: ['workNoteEntries'], GetRecentWorkNotes: ['workNoteEntries'],
  GetInv: ['HWINVs', 'SWINVs'], GetInvConfig: ['Config'], activeSessions: ['sessionList'], postcode: ['severity', 'postcode', 'description'],
  user_sshkey: ['user_sshkey1', 'user_sshkey2', 'user_sshkey3', 'user_sshkey4'], bootCapFileData: ['bootCapCount', 'systemTime',
    'bootCapEnabled', 'bootCapDirPath', ...[0, 1, 2].flatMap((i) => [`bootCapFname${i}`, `bootCapDate${i}`, `bootSortDate${i}`])],
  diagArp: ['diagnosticCmd', 'root'], diagIfconfig: ['diagnosticCmd', 'root'], diagNetStat: ['diagnosticCmd', 'root'],
  diagPing: ['diagnosticCmd', 'root'], diagGetTraceLog: ['diagnosticCmd', 'root'], vfkLicense: ['vfkLicense', 'vfkListSDInfo'],
  spfwInfo: ['spfwInfo', 'spfwVer'],
};
// Names that were seen answering nothing at all: they cannot prove that an answer is the right one.
// Then fwVersion is asked first, and nothing foreign may come with it.
const SILENT = new Set(('ad_certificate batteries ca_certificate user_certificate fans fansRedundancy powerSupplies psRedundancy ' +
  'removableStorage rmvsRedundancy systemLevel temperatures voltages intrusion fwSemStatus fwUpdateState GetRecentWorkNotes GetWorkNotes ' +
  'IdentifyEnable IdentifyTimeout initCountdown pbtEnabled pbThreshWatts powergraphdata presentCountdown remoteFileshrPwd ' +
  'remoteFileshrUser GetInvConfig vfkListSDInfoDell psRedundancyPolicy fwProgress fwUpdate spfwInfo diagArp diagIfconfig diagNetStat ' +
  'diagPing diagGetTraceLog certificate postcode user_sshkey activeSessions eventLogEntries RecentEventLogEntries racLogEntries').split(' '));
const COMMON = new Set(['status', 'fwVersion', 'netConfig', 'powerOn', 'root']);
const bare = (n) => n.replace(/\(.*/, '');
const expected = (n) => ANSWERS[bare(n)] || [bare(n)];

// An answer that is not waited for comes to the next request: giving up is the last resort.
const TIMEOUT = 300000;

export class Api {
  #st1 = ''; #st2 = ''; #chain = Promise.resolve(); #generation = 0;
  user = ''; stopped = null; onExpired = () => {}; onStopped = () => {}; onBusy = () => {};

  constructor(store = globalThis.sessionStorage) {
    this.store = store;
    try { const s = JSON.parse(store.getItem('session') || 'null'); if (s && /^\w{8,64}$/.test(s.st2)) { this.#st2 = s.st2; this.user = String(s.user); this.#st1 = /^\w{8,64}$/.test(s.st1 || '') ? s.st1 : ''; } } catch { /* none */ }
  }
  get loggedIn() { return this.#st2 !== ''; }
  // The session is over without a request: the iDRAC restarts.
  forget() { this.#drop(); }

  #drop() {
    this.#st1 = this.#st2 = ''; this.#generation++;
    try { this.store.removeItem('session'); } catch { /* private mode */ }
  }

  // Queue, then one fetch. Nothing else in the application calls fetch.
  #send(method, path, body, { auto = false, open = false, wanted, set = false } = {}) {
    const gen = this.#generation;
    const run = async () => {
      const ok = (method === 'GET' && path === '/login.html' && open) || (method === 'POST' && path === '/data/login' && body) || (method === 'GET' && (path === '/data/logout' || JNLP.test(path) || RIGHTS.test(path) || TITLE.test(path))) || (method === 'POST' && path === '/chuser' && set && CHUSER.test(body)) || (method === 'GET' && set && (CSR.test(path) || TEXTDIAG.test(path))) || (method === 'POST' && set && body instanceof FormData && UPLOAD.test(path)) || (method === 'POST' && set === 'empty' && body === '' && path === '/data?set=')
        || (method === 'POST' && set === 'firmware' && ((FWUPLOAD.test(path) && fwImage(body)) || (body === '' && path === '/data/fwCancel')))
        || (method === 'POST' && body === '' && (GET.test(path) || PREVIEW.test(path) || (set && path.startsWith('/data?set=') && settable(path.slice(10)))));
      if (!ok || (!set && /[?&,]set=/i.test(path))) throw new ApiError('refused', path);
      if (!open && gen !== this.#generation) throw new ApiError('cancelled');
      if (wanted && !wanted()) throw new ApiError('cancelled');
      if (!open && this.stopped) throw new ApiError('stopped', this.stopped);
      const headers = method === 'POST' && !(body instanceof FormData) ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {};
      if (auto) headers.idracAutoRefresh = '1';
      if (this.#st2 && path !== '/data/login') headers.ST2 = this.#st2;
      const stop = new AbortController(); const timer = setTimeout(() => stop.abort(), set === 'firmware' ? 3600000 : TIMEOUT);
      this.onBusy(true, auto);
      try {
        const r = await demoFetch(path, { method, headers, body: method === 'POST' ? body : undefined, credentials: 'same-origin',
          cache: 'no-store', redirect: 'manual', signal: stop.signal });
        const text = r.type === 'opaqueredirect' ? '' : await r.text();
        return { status: r.status, text, redirected: r.type === 'opaqueredirect' };
      } catch (e) {
        // The answer may still come, for the next request: do not send one.
        if (e.name === 'AbortError') { this.#halt('timeout'); throw new ApiError('timeout'); }
        throw new ApiError('network', e.message);
      } finally { clearTimeout(timer); this.onBusy(false); }
    };
    const p = this.#chain.then(run, run);
    this.#chain = p.catch(() => {});
    return p;
  }

  #halt(why) { if (!this.stopped) { this.stopped = why; this.onStopped(why); } }
  #expired() { this.#drop(); this.onExpired(); throw new ApiError('expired'); }

  // The Active Directory user domains that Dell's login page writes into its script (ESP, before any session), for the same
  // list as Dell's. null when the page cannot be read; [] when Active Directory is off.
  async loginDomains() {
    let r; try { r = await this.#send('GET', '/login.html', undefined, { open: true }); } catch { return null; }
    if (r.status !== 200 || r.redirected) return null;
    const mode = /var LDAPEnableMode = "(\d*)";/.exec(r.text); if (!mode) return null;
    if (mode[1] !== '2') return [];
    const out = [];
    for (const m of r.text.matchAll(/my_trim\( '\s*([^'<>\\]*?)\s*' \);/g)) if (/^[\w.-]{1,254}$/.test(m[1]) && !out.includes(m[1])) out.push(m[1]);
    return out;
  }

  async login(user, password) {
    const enc = (s) => [...s].map((c) => (c === '§' ? '%A7' : encodeURIComponent(c))).join('');
    this.#drop(); this.stopped = null;
    const r = await this.#send('POST', '/data/login', `user=${enc(user)}&password=${enc(password)}`, { open: true });
    if (r.status !== 200) throw new ApiError('http', String(r.status));
    let a; try { a = parseAnswer(r.text); } catch { throw new ApiError('badanswer'); }
    if (a.get('status') !== 'ok') throw new ApiError('login', a.get('errorMessage') || '99');
    const code = a.get('authResult');
    if (code !== '0') throw new ApiError('login', /^\d{1,2}$/.test(code || '') ? code : '99');
    const m = /[?&,]ST2=(\w{8,64})/.exec(a.get('forwardUrl') || ''), m1 = /[?&,]ST1=(\w{8,64})/.exec(a.get('forwardUrl') || '');
    this.#st2 = m ? m[1] : '';
    if (!m) throw new ApiError('badanswer');
    this.#keep(user, m1 ? m1[1] : '');
  }

  #keep(user, st1) {
    this.#st1 = st1; this.user = user; this.#generation++;
    try { this.store.setItem('session', JSON.stringify({ st2: this.#st2, st1, user })); } catch { /* private mode */ }
  }

  // A session opened by Dell's pages, whose console links lead here with its tokens.
  adopt(st1, st2, user) {
    if (!/^\w{8,64}$/.test(st1) || !/^\w{8,64}$/.test(st2) || !/^[\x21-\x7e]{0,64}$/.test(user)) return false;
    this.stopped = null; this.#st2 = st2; this.#keep(user, st1);
    return true;
  }
  get hasConsoleToken() { return this.#st1 !== ''; }

  async logout() {
    const had = this.loggedIn, stopped = this.stopped; this.#generation++;
    try { if (had) await this.#send('GET', '/data/logout', undefined, { open: true }); } catch { /* the session will time out */ }
    this.#drop(); this.stopped = stopped;
  }

  // The name of the user of a session handed over by Dell's pages (single sign-on): from Dell's title.html. Kept when found.
  async userName() {
    if (!this.loggedIn || !this.#st1) return '';
    let r; try { r = await this.#send('GET', `/title.html?ST1=${this.#st1}`); } catch (e) { if (e.code === 'stopped' || e.code === 'timeout') throw e; return ''; }
    const u = r.status === 200 && !r.redirected ? userOf(r.text) : null;
    if (u) this.#keep(u, this.#st1);
    return u || '';
  }

  // The privileges of this session (a bit mask, Dell's), for local and directory users alike; null when Dell's page cannot be
  // read (no ST1, an error, another page): then the caller looks for the user in the list of users.
  async rights() {
    if (!this.loggedIn || !this.#st1) return null;
    let r; try { r = await this.#send('GET', `/index.html?ST1=${this.#st1}`); } catch (e) { if (e.code === 'stopped' || e.code === 'timeout') throw e; return null; }
    return r.status === 200 && !r.redirected ? rightsOf(r.text) : null;
  }

  // `wanted` is asked again when the turn of the request comes: the user may have left the page.
  async get(names, { auto = false, wanted } = {}) {
    if (!this.loggedIn) return this.#expired();
    const list = [...new Set(names)];
    if (!list.length || !list.every((n) => ONE.test(n))) throw new ApiError('refused', list.join());
    const guarded = SILENT.has(bare(list[0])) && !list.includes('fwVersion');
    const ask = guarded ? ['fwVersion', ...list] : list[0] !== 'fwVersion' && SILENT.has(bare(list[0]))
      ? ['fwVersion', ...list.filter((n) => n !== 'fwVersion')] : list;
    const r = await this.#send('POST', `/data?get=${ask.join()}`, '', { auto, wanted });
    if (r.status === 401 || r.redirected) return this.#expired();
    if (r.status !== 200) throw new ApiError('http', String(r.status));
    let a;
    try { a = parseAnswer(r.text); } catch (e) {
      if (!(e instanceof BadAnswer)) throw e;
      if (e.message === 'html' && /name=["']?password|login/i.test(r.text)) return this.#expired();
      throw new ApiError('badanswer', e.message);
    }
    const first = expected(ask[0]);
    const allowed = new Set([...COMMON, ...ask.flatMap(expected)]);
    // A foreign container is a group the iDRAC answers for one of its members; a foreign value is not.
    const foreign = list.every((n) => SILENT.has(bare(n))) && [...a.root.children].some((e) => !allowed.has(e.nodeName) && !e.children.length);
    if (!first.some((n) => a.has(n)) || foreign) {
      if (a.get('status') === 'error' && !foreign) throw new ApiError('server', a.get('message') || a.get('errorMsg') || '');
      this.#halt('shifted'); throw new ApiError('shifted');
    }
    return a;
  }

  // Never sent again by itself: an answer that is lost says nothing about what was done.
  // answers: other elements that the answer of this request has (forms.js).
  async set(query, { answers = [] } = {}) {
    if (!this.loggedIn) return this.#expired();
    if (!settable(query)) throw new ApiError('refused', 'set');
    const r = await this.#send('POST', `/data?set=${query}`, '', { set: true });
    if (r.status === 401 || r.redirected) return this.#expired();
    if (r.status === 403) throw new ApiError('readonly');
    if (r.status !== 200) throw new ApiError('http', String(r.status));
    let a; try { a = parseAnswer(r.text); } catch { throw new ApiError('badanswer'); }
    // The answer of another request: out of step. A refusal is <status>error</status> with errorMsg ("Insufficient
    // privileges." for a directory user without the right: the page cannot know its rights).
    // answers '*': the firmware steps, whose answers carry status elements not all seen yet; only the status is read.
    if (answers !== '*' && a.top().some((n) => !['status', 'message', 'errorMsg', 'vfkLibStatus', ...answers].includes(n))) { this.#halt('shifted'); throw new ApiError('shifted'); }
    if (a.get('status') !== 'ok') throw new ApiError('server', a.get('message') || a.get('errorMsg') || '');
    return a;
  }

  // The form of a user (useredit): one POST, its answer a status, as /data?set.
  async chuser(body) {
    if (!this.loggedIn) return this.#expired();
    if (!CHUSER.test(body)) throw new ApiError('refused', 'chuser');
    const r = await this.#send('POST', '/chuser', body, { set: true });
    if (r.status === 401 || r.redirected) return this.#expired();
    if (r.status === 403) throw new ApiError('readonly');
    if (r.status !== 200) throw new ApiError('http', String(r.status));
    let a; try { a = parseAnswer(r.text); } catch { throw new ApiError('badanswer'); }
    if (a.top().some((n) => !['status', 'message', 'errorMsg'].includes(n))) { this.#halt('shifted'); throw new ApiError('shifted'); }
    if (a.get('status') !== 'ok') throw new ApiError('server', a.get('message') || a.get('errorMsg') || '');
    return a;
  }

  // An upload: parts [name, text or File], as the original form sends them. The answer is the XML of the script: status ok and
  // no statusMessage when it worked; a statusMessage is the iDRAC's refusal (a code), thrown as 'server'.
  async upload(script, parts) {
    if (!this.loggedIn) return this.#expired();
    if (!this.#st1 || !uploadable(script, parts)) throw new ApiError('refused', 'upload');
    const body = new FormData(); for (const [n, v] of parts) { if (v instanceof Blob) body.append(n, v, v.name ?? ''); else body.append(n, v); }
    const r = await this.#send('POST', `/upload/${script}.esp?ST1=${this.#st1}`, body, { set: true });
    if (r.status === 401 || r.redirected) return this.#expired();
    if (r.status !== 200) throw new ApiError('http', String(r.status));
    let a; try { a = parseAnswer(r.text); } catch { throw new ApiError('badanswer'); }
    if (a.top().some((n) => !['status', 'statusMessage', 'message', 'receivedBytes'].includes(n))) { this.#halt('shifted'); throw new ApiError('shifted'); }
    if (a.get('status') !== 'ok') throw new ApiError('server', a.get('statusMessage') || a.get('message') || '');
    const m = a.get('statusMessage'); if (m) throw new ApiError('server', m);
    return a;
  }

  // The firmware image (Dell's fwupdate.html): its answer is status ok, with receivedBytes; anything else is a refusal.
  async fwUpload(file) {
    if (!this.loggedIn) return this.#expired();
    if (!this.#st1) throw new ApiError('refused', 'fwupload');
    const body = new FormData(); body.append('firmwareUpdate', file, file.name || 'firmimg.d6');
    const r = await this.#send('POST', `/fwupload/fwupload.esp?ST1=${this.#st1}`, body, { set: 'firmware' });
    if (r.status === 401 || r.redirected) return this.#expired();
    if (r.status !== 200) throw new ApiError('http', String(r.status));
    let a; try { a = parseAnswer(r.text); } catch { throw new ApiError('badanswer'); }
    if (a.get('status') !== 'ok') throw new ApiError('server', a.get('statusMessage') || a.get('message') || '');
    const got = a.get('receivedBytes');
    if (got !== null && /^\d+$/.test(got.trim()) && +got < file.size) throw new ApiError('server', 'short');
    return a;
  }

  // The release of the update lock, which is not a name:value pair.
  async fwPost(path) {
    if (!this.loggedIn) return this.#expired();
    const r = await this.#send('POST', path, '', { set: 'firmware' });
    if (r.status === 401 || r.redirected) return this.#expired();
    return r.status;
  }

  // The empty set that the server certificate page sends after its upload; status ok and no statusMessage.
  async afterCert() {
    if (!this.loggedIn) return this.#expired();
    const r = await this.#send('POST', '/data?set=', '', { set: 'empty' });
    if (r.status === 401 || r.redirected) return this.#expired();
    if (r.status !== 200) throw new ApiError('http', String(r.status));
    let a; try { a = parseAnswer(r.text); } catch { throw new ApiError('badanswer'); }
    if (a.top().some((n) => !['status', 'statusMessage', 'message'].includes(n))) { this.#halt('shifted'); throw new ApiError('shifted'); }
    if (a.get('status') !== 'ok') throw new ApiError('server', a.get('message') || '');
    return a;
  }

  // A new certificate signing request: the iDRAC makes it and answers with it (PEM text).
  async csr(args) {
    if (!this.loggedIn) return this.#expired();
    const path = `/bindata?set=serverCSR(${args})`;
    if (!CSR.test(path)) throw new ApiError('refused', 'csr');
    const r = await this.#send('GET', path, undefined, { set: true });
    if (r.status === 401 || r.redirected) return this.#expired();
    if (r.status !== 200) throw new ApiError('http', String(r.status));
    if (!/-----BEGIN (NEW )?CERTIFICATE REQUEST-----[A-Za-z0-9+/=\s]+-----END (NEW )?CERTIFICATE REQUEST-----/.test(r.text)) {
      if (/name=["']?password|login/i.test(r.text)) return this.#expired();
      throw new ApiError('badanswer');
    }
    return r.text;
  }

  // The text report of a directory test: the iDRAC runs the test again and answers plain text.
  async text(path) {
    if (!this.loggedIn) return this.#expired();
    if (!TEXTDIAG.test(path)) throw new ApiError('refused', 'textdata');
    const r = await this.#send('GET', path, undefined, { set: true });
    if (r.status === 401 || r.redirected) return this.#expired();
    if (r.status !== 200) throw new ApiError('http', String(r.status));
    if (/^\s*</.test(r.text) || !/\S/.test(r.text)) { if (/name=["']?password|login/i.test(r.text)) return this.#expired(); throw new ApiError('badanswer'); }
    return r.text;
  }

  // The tokens of a console session, from the start file of the Java console (one GET, as Dell's pages do).
  // A session opened before ST1 was kept has to log in again.
  async consoleTokens() {
    if (!this.loggedIn || !this.#st1) return this.#expired();
    const host = location.hostname.replace(/^\[|\]$/g, '');
    const r = await this.#send('GET', `/viewer.jnlp(${host}@0@idrac@${Date.now()}@ST1=${this.#st1})`, undefined);
    if (r.status === 401 || r.redirected) return this.#expired();
    if (r.status !== 200) throw new ApiError('http', String(r.status));
    const arg = (k) => (new RegExp(`<argument>\\s*${k}=([^<]*)</argument>`).exec(r.text) || [])[1];
    const user = arg('user'), passwd = arg('passwd');
    if (/name=["']?password|login/i.test(r.text) && !user) return this.#expired();
    if (!user || !passwd) throw new ApiError('badanswer');
    return { user, passwd };
  }

  // As Dell's summary page: ask for a capture (the answer is empty), then load the picture.
  async preview(manual) {
    const t = Date.now();
    const r = await this.#send('POST', `/data?get=consolepreview[${manual ? 'manual' : 'auto'} ${t}]`, '', { auto: !manual });
    if (r.status === 401 || r.redirected) return this.#expired();
    if (r.status !== 200) throw new ApiError('http', String(r.status));
    return `${PREVIEW_IMAGE}?${t}`;
  }
}
