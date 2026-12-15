// What the pages that can be changed send: the order of the fields, their encoding, the checks of the original page,
// what is greyed, what is confirmed. Pure data and functions, no DOM. See docs/web-forms.md and web-forms.csv.
//
// Field: n: data name. kind: check, text, raw (text that is not escaped), select, radio. lock: shown, never edited
// here, its current value is sent as it is. hidden: no control. secret: never in a message. num, port, v4, v6: how a
// value that is read back is compared.

import { relayKnown } from './relayport.js';

export const esc = (s) => encodeURIComponent(String(s).replace(/[\\:,()=&?]/g, '\\$&'));
// The other escaping of the original pages (escapeStr of functions.js): backslashes doubled, then each of these characters as
// @0 and its code in hexadecimal. Work notes, the CSR and /chuser use it.
export const atEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/[@(),:?=&#+`{}|;<> ]/g, (ch) => `@0${ch.charCodeAt(0).toString(16)}`);

// ---------------------------------------------------------------- checks, as those of the original pages
export const num = (s) => (/^\d+$/.test(s) ? parseInt(s, 10) : /^0[xX][\dA-Fa-f]+$/.test(s) ? parseInt(s.slice(2), 16) : null);
export const portNum = (s) => (/^0\d*$/.test(s) ? (/^[0-7]*$/.test(s) ? parseInt(s, 8) : null) : num(s));
const inRange = (n, min, max) => n !== null && n >= min && n <= max;
const range = (min, max) => (s) => (inRange(num(s), min, max) ? null : `Enter a number from ${min} to ${max}.`);
const zeroOr = (min, max) => (s) => (num(s) === 0 || inRange(num(s), min, max) ? null : `Enter 0, or a number from ${min} to ${max}.`);
export const isV4 = (s) => {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) return false;
  const [a, b, c, d] = s.split('.').map(Number);
  return a >= 1 && a <= 223 && a !== 127 && b <= 255 && c <= 255 && d >= 1 && d <= 254;
};
const canon6 = (s) => { try { return new URL(`http://[${s}]/`).hostname; } catch { return null; } };
export const isV6 = (s) => /^[\dA-Fa-f:]{2,60}$/.test(s) && canon6(s) !== null;
export const isEmail = (s) => {
  const m = /^([^@\s]+)@((?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)*[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)$/.exec(s);
  return !!m && s.length <= 64 && !s.startsWith('.') && !m[1].endsWith('.');
};
const ascii = (s) => (/^[\x20-\x7e]*$/.test(s) ? null : 'Only ASCII characters can be used here.');
const wellFormed = (s) => { try { encodeURIComponent(s); return true; } catch { return false; } };

const f = (kind) => (n, o = {}) => ({ n, kind, ...o });
const c = f('check'), x = f('text'), s = f('select'), r = f('radio');
const num_ = { num: true }, lock = { lock: true };
const hid = (n) => x(n, { hidden: true });
// the name of an action: sent only by the action's button
const act_ = (n) => x(n, { hidden: true, value: '1' });
// a value of this page only, never sent under its own name
const loc = (n, o = {}) => ({ n, kind: 'text', local: true, ...o });
const four = [1, 2, 3, 4];
const trimmed = (q) => q.replace(/^\s+|\s+$/g, '');
const SERVER_CONTROL = 'The server is powered or reset as chosen: what runs on it may lose unsaved work.';
const CLEAR_LOG = 'Every entry of the log is deleted.';
const RESET = { right: 2, build: () => 'iDracReset:1', reset: true,
  confirm: () => ['The iDRAC restarts: every session, this one too, is closed. It can be reached again after a few minutes, with a new login.'] };
// The redundancy policy: one bit per mode; the original page offers none, or the highest mode that the supplies can do.
// Role groups of the directories: the privilege is the sum of nine boxes; a role sets them, or none of the four is shown.
const groupFields = (p, a) => [1, 2, 3, 4, 5].flatMap((i) => {
  const raw = a.raw(`${p}${i}Priv`), priv = /^\s*\d+\s*$/.test(raw || '') ? +raw : null;
  return [x(`${p}${i}Name`), loc(`${p}${i}Priv.role`, { value: priv === null ? null : ROLE_OF[priv] ?? '' }),
    ...[...Array(9).keys()].map((b) => c(`${p}${i}Priv.b${b}`, { local: true, value: priv === null ? null : (priv >> b) & 1 ? '1' : '0' }))];
});
const groupPriv = (v, p, i) => [...Array(9).keys()].reduce((m, b) => m + (v[`${p}${i}Priv.b${b}`] === '1' ? 2 ** b : 0), 0);
const groupEdit = (now, k) => {
  const m = /^(\w+?)(\d)Priv\.(role|b\d)$/.exec(k); if (!m) return;
  const [, p, i] = m;
  if (m[3] === 'role' && ROLE_OF[now[k]] !== undefined) for (let b = 0; b < 9; b++) now[`${p}${i}Priv.b${b}`] = (+now[k] >> b) & 1 ? '1' : '0';
  if (m[3] !== 'role') now[`${p}${i}Priv.role`] = ROLE_OF[groupPriv(now, p, i)] ?? '';
};
// isPrintable of the directory pages: ASCII 33 to 126, and the space when it is allowed.
const printable = (q, space) => (space ? /^[\x20-\x7e]*$/ : /^[\x21-\x7e]*$/).test(q);
const PRINT = 'Only printable characters can be used here.', PRINT_NS = 'Only printable characters, without spaces, can be used here.';
const longOr = (q, max, space) => (q.length > max ? `At most ${max} characters.` : !printable(q, space) ? (space ? PRINT : PRINT_NS) : null);
// The port of the LDAP server: 0x hexadecimal and 0 octal are turned into decimal, as the original page does before it sends it.
const dellPort = (q) => (/^0[xX][\dA-Fa-f]+$/.test(q) ? String(parseInt(q.slice(2), 16)) : /^0[0-7]*$/.test(q) ? String(parseInt(q, 8)) : q);
// The user domains of Active Directory: a list of at most 40, one per line here. Dell's page joins them with * into 40 slots
// and cuts them again at each *, so a domain that has a * takes two slots, as there.
const AD_DOMAINS = [...Array(40).keys()].map((i) => `ADUserDomain${i + 1}`);
const adDomains = (q) => q.split(/\r?\n/).filter((d) => d !== '');
const adDomainSlots = (q) => { const l = adDomains(q).slice(0, 40); const all = [...l, ...Array(40 - l.length).fill('')].join('*').trim().split('*'); return [...all.slice(0, 39), all.slice(39).join('*')]; };
// A domain controller (isValidDomainName, Valid_IPV4, isValidIpv6Addr of the original page): a host name, an IPv4 address whose
// first number is 1 to 223 and not 127, or an IPv6 address that is not unspecified, loopback or multicast.
const adHost = (q) => {
  if (q.length <= 255 && /^[a-zA-Z0-9.-]*$/.test(q) && !/^[.-]|[.-]$/.test(q)) {
    if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(q)) return true;
    const n = q.split('.').map(Number); return n[0] >= 1 && n[0] <= 223 && n[0] !== 127 && n.every((y) => y <= 255) && q !== '255.255.255.255';
  }
  const c6 = /^[\dA-Fa-f:.]{2,45}$/.test(q) ? canon6(q) : null;
  return !!c6 && c6 !== '[::]' && c6 !== '[::1]' && !/^\[ff/i.test(c6);
};
// Tests of the directory services (adtest.html, ldaptest.html): addiag(user,password,0) answers the results; Save as asks
// textdata?set=addiag(user,password,1 or 2), a text report that the browser saves. The answer of the last test, by page.
export const DIAG = ['DcSRVLookupEnable', 'GcSRVLookupEnable', 'adSSOKeytabExists', 'adSSOKeytabValid', 'adSSOGetTGT', 'adPingServer', 'adDirServerDNS', 'adDNSLookupDC', 'adDNSLookupGC',
  ...[1, 2, 3, 4].flatMap((i) => [`adConnDC${i}`, `adConnDC${i}SSL`, `adConnGC${i}`, `adConnGC${i}SSL`]), 'ldapConnGC1SSL', 'adCertValidation', 'ldapDRACDevObjExists', 'adUserAuthentication', 'adUserAuthorization', 'adDRACDevObjExists', 'adTestLog'];
export const diagOf = new Map();
// The first backslash of a domain\user name is doubled, as the original pages do (the Active Directory test; both Save as).
const diagUser = (q) => { const i = q.indexOf('\\'); return i < 0 ? q : `${q.slice(0, i)}\\${q.slice(i)}`; };
const ldapEnc = (q) => encodeURIComponent(q).replace(/\(/g, '%28').replace(/\)/g, '%29');
const diagForm = (id, ad) => {
  const max = ad ? 512 : 254, chk = (q) => (!q ? 'Enter a value.' : q.length > max ? `At most ${max} characters.` : !printable(q, !ad) ? (ad ? PRINT_NS : PRINT) : null);
  return {
    fields: [loc('dt.user', { value: '' }), loc('dt.pw', { value: '', secret: true })], noApply: true, right: 0, names: ['addiag'],
    check: { 'dt.user': chk, 'dt.pw': chk },
    actions: {
      test: { right: 0, keep: true, say: 'The test is over: see the results.', run: async (v, arg, io) => {
        // eslint-disable-next-line no-restricted-globals -- escape() is what the original page uses
        const q = ad ? `addiag(${escape(diagUser(v['dt.user']))},${escape(v['dt.pw'])},0)` : `addiag(${ldapEnc(v['dt.user'])},${ldapEnc(v['dt.pw'])},0)`;
        diagOf.set(id, await io.set(q, { answers: DIAG })); return null;
      } },
      save: { right: 0, keep: true, off: () => !diagOf.has(id), say: 'The report was saved as a file.', run: async (v, arg, io) => {
        io.save(ad ? 'adtest.txt' : 'ldaptest.txt', await io.text(`/textdata?set=addiag(${encodeURIComponent(diagUser(v['dt.user']))},${encodeURIComponent(v['dt.pw'])},${ad ? 1 : 2})`)); return null;
      } },
    },
  };
};
// Uploads (certupload.jsesp, sshkeyupload.html, adcertupload.jsesp): the hidden fields of the original form, then the file.
// The answer must be status ok without statusMessage; a statusMessage is a code that the original page turns into a text.
const PARTS = [['caller', ''], ['pageCode', ''], ['pageId', '2'], ['pageName', ''], ['index', '8']];
const NO_FILE = 'Choose a file.';
const UPLOAD_ERR = { errorExistingCsrCantDetermine: 'The iDRAC cannot find the signing request that this certificate answers.', errorCsrValidationFailed: 'This certificate does not match the signing request of the iDRAC.',
  errorCannotCopyCertificate: 'The iDRAC could not save the certificate.', errorX509CertNotYetValid: 'The certificate is not valid yet.', errorX509CertHasExpired: 'The certificate has expired.',
  errorX509GetIssuerCertLocally: 'The certificate of its issuer is not known.', errorX509LookupLoadFile: 'The file could not be read as a certificate.', errorKrbkeytabValidationFailed: 'This file is not a valid Kerberos keytab.' };
export const uploadError = (m) => UPLOAD_ERR[m] || (/SSHKeyUploadFailed/.test(m || '') ? 'The iDRAC refused the SSH key.' : 'The iDRAC refused the file.');
const fileField = (n) => ({ n, kind: 'file', local: true, value: '' });
const upload = async (io, script, parts) => { try { await io.upload(script, parts); return null; } catch (e) { if (e.code === 'server') return ['Not saved.', uploadError(e.detail)]; throw e; } };
const uploadForm = (part, { user = false, more = [], right = 2, after } = {}) => ({
  fields: [fileField('up.file')], right, always: true, noCompare: true, say: 'Upload complete.', unsent: () => ['up.file'],
  check: { 'up.file': (q, v, e) => (e.file?.('up.file') ? null : NO_FILE) },
  run: async (v, b, io, e) => (await upload(io, 'upload', [...PARTS, ...(user ? [['userId', e.param]] : []), [part, e.file('up.file')], ...more])) || (after ? after(io) : null),
});
// isValidEmail of the original pages, as it is: the domain is checked without its last character.
const dellEmail = (s) => {
  const at = s.indexOf('@'), dom = s.substring(at + 1, s.length - 1);
  return !(at <= 0 || s.indexOf('.') === 0 || s.indexOf('@', at + 1) !== -1 || s[at - 1] === '.' || s[at + 1] === '.' || s.includes(' ')
    || dom.length > 255 || /^[.-]|[.-]$/.test(dom) || !/^[A-Za-z0-9.-]*$/.test(dom));
};
// Users: the one of the page (its number), the role of a set of privileges, what the original page sends as the name.
const userOf = (a, id) => a.list(null, 'user').find((u) => (u.get('id') || '').trim() === id && /^([2-9]|1[0-6])$/.test(id));
const ROLE_OF = { 511: '511', 499: '499', 1: '1', 0: '0' };
const userPrivs = (v) => [...Array(9).keys()].reduce((m, b) => m + (v[`u.p${b}`] === '1' ? 2 ** b : 0), 0);
const isNew = (e) => (e.base?.['u.name'] ?? null) === '';
// A disabled user that has a name keeps the one it has: Dell's page puts it back before it checks anything.
const userName = (v, e) => trimmed(v['u.enabled'] !== '1' && !isNew(e) ? e.base['u.name'] : v['u.name'] || '');
const pwNeeded = (v, e) => v['u.chpw'] === '1' || isNew(e);
// vFlash: the partitions of vfkListPartition, the card ready for them (Dell's pages go back to the SD card page otherwise).
export const vfkParts = (a) => a.list(null, 'vfkPartition').filter((p) => /^\d{1,2}$/.test(p.get('vfkPartID') || ''));
const vfkReady = (e) => e.get('vfkSDCardPresent') === '1' && e.get('vfkSDEnable') === '1' && e.get('vfkCardInitStatus') === '1';
const VFK_ERR = { 1: 'No SD card was found.', 2: 'The SD card is busy.', 4: 'vFlash is disabled.', 6: 'The SD card is write-protected.', 7: 'The SD card has to be initialised first.',
  8: 'There is no such partition.', 15: 'The partition is in use.', 16: 'The partition is read-only.', 17: 'The partition is in use.', 18: 'The partition is attached.', 29: 'The partition is in use.',
  30: 'The partition is in use.', 31: 'The partition is attached.', 32: 'The partition is detached.', 33: 'The partition is read-only.', 98: 'This SD card is not supported.' };
export const vfkError = (code) => VFK_ERR[code] || 'The SD card refused the request.';
const capOf = (e) => (+(e.get('redundancyCapability') ?? 0) & 15);
const single = (c) => [1, 2, 4, 8].includes(c);
const SMART = (v) => v.scEnabled === '1' || v.scEnabled === '2';
const noCard = (e) => e.amea === '0' || e.amea === '';

export const FORMS = {
  services: {
    fields: [c('webEnabled'), x('webTimeout', num_), c('sshEnabled'), x('sshTimeout', num_), c('telnetEnabled'), x('telnetTimeout', num_), c('racadmEnabled'), c('snmpEnabled'),
      x('snmpCommunityServices', { secret: true }), c('asrEnabled'), hid('scEnabled'), c('romDisabled'), c('racadmDisabled'), s('websslEncryption', { ...lock, opts: () => ['0', '1', '2', '3'] }),
      x('webHTTPPort', lock), x('webHTTPSPort', lock), x('sshPort', lock), x('telnetPort', lock)],
    fix: (v, e) => { if (noCard(e)) v.racadmEnabled = '0'; },
    off: (v, e) => [...(SMART(v) ? ['sshEnabled', 'sshTimeout', 'telnetEnabled', 'telnetTimeout'] : []), ...(v.scEnabled === '1' || noCard(e) ? ['racadmEnabled'] : [])],
    check: { webTimeout: range(60, 10800), sshTimeout: zeroOr(60, 10800), telnetTimeout: zeroOr(60, 10800),
      snmpCommunityServices: (q, v) => (v.snmpEnabled !== '1' ? null : !q.trim() ? 'Enter a community name.' : ascii(q)) },
    confirm: (v, b) => [
      b.webEnabled === '1' && v.webEnabled === '0' && 'The web server will stop: these pages will not answer any more, and only another way, such as RACADM, can start it again.',
      b.sshEnabled === '1' && v.sshEnabled === '0' && 'SSH will refuse every connection until it is enabled again.',
      b.telnetEnabled === '0' && v.telnetEnabled === '1' && 'Telnet sends everything, passwords too, unencrypted over the network.',
      b.snmpEnabled === '0' && v.snmpEnabled === '1' && 'The SNMP agent will answer anyone on the network who knows the community name, which is sent unencrypted.'],
  },
  serial: {
    fields: [c('racSerialEnabled'), x('racTimeout', num_), c('racRedirectEna'), s('racBaud'), x('racEscKey'), x('racHistBuf', num_), x('racLoginCmd'), s('ipmiConMode'), s('ipmiBaud'), s('ipmiFlow'), s('ipmiPrivLevel'), hid('scEnabled')],
    off: (v) => [...(SMART(v) ? ['racSerialEnabled'] : []), ...(SMART(v) || v.racSerialEnabled === '1' ? ['ipmiConMode', 'ipmiBaud', 'ipmiFlow', 'ipmiPrivLevel'] : []),
      ...(SMART(v) || v.racSerialEnabled !== '1' ? ['racTimeout', 'racRedirectEna', 'racBaud', 'racEscKey', 'racHistBuf', 'racLoginCmd'] : [])],
    block: (v) => SMART(v),
    check: { racTimeout: (q, v) => (v.racSerialEnabled === '1' ? zeroOr(60, 1920)(q) : null), racHistBuf: (q, v) => (v.racSerialEnabled === '1' ? range(1, 8192)(q) : null) },
  },
  terminal: { fields: ['lineEditEnabled', 'deleteControl', 'echoControl', 'handshakingControl', 'newLineSeq', 'inputNewLineSeq'].map((n) => s(n)) },
  sol: { fields: [c('serialOverLanEnabled'), s('serialOverLanBaud'), s('serialOverLanPriv')], off: (v) => (v.serialOverLanEnabled === '1' ? [] : ['serialOverLanBaud', 'serialOverLanPriv']) },
  soladv: { fields: [x('serialOverLanAccInt', num_), x('serialOverLanSendThsh', num_)], check: { serialOverLanAccInt: range(1, 255), serialOverLanSendThsh: range(1, 255) } },
  seladvopt: { fields: [c('OemEventFilteringEnabled')] },
  remotesyslog: {
    fields: [c('remoteSyslogEnabled'), ...[1, 2, 3].map((i) => x(`remoteSyslogSvr${i}`)), x('remoteSyslogPort', { port: true })],
    hide: noCard,
    off: (v, e) => (noCard(e) ? ['remoteSyslogEnabled', 'remoteSyslogPort'] : []).concat(noCard(e) || v.remoteSyslogEnabled !== '1' ? [1, 2, 3].map((i) => `remoteSyslogSvr${i}`) : []),
    check: {
      ...Object.fromEntries([1, 2, 3].map((i) => [`remoteSyslogSvr${i}`, (q) => (/^[\w.:-]*$/.test(q) ? null : 'Only letters, digits and - . _ : can be used here.')])),
      remoteSyslogPort: (q, v, e) => (!inRange(portNum(q), 1, 65535) ? 'Enter a number from 1 to 65535.'
        : ['webHTTPPort', 'webHTTPSPort', 'sshPort', 'telnetPort', 'kvmPort'].some((n) => portNum((e.get(n) ?? '').trim()) === portNum(q)) || relayKnown()?.port === portNum(q)
          ? 'Another service already uses this port.' : null),
    },
  },
  networkadv: {
    fields: [c('ipRangeEnabled', lock), x('ipRangeAddress', lock), x('ipRangeSubnetMask', lock), c('ipBlockingEnabled'), x('ipBlockingFailCount', num_), x('ipBlockingFailWindow', num_), x('ipBlockingPenaltyTime', num_)],
    off: (v) => (v.ipBlockingEnabled === '1' ? [] : ['ipBlockingFailCount', 'ipBlockingFailWindow', 'ipBlockingPenaltyTime']),
    check: Object.fromEntries([['ipBlockingFailCount', 2, 16], ['ipBlockingFailWindow', 10, 65535], ['ipBlockingPenaltyTime', 10, 65535]].map(([n, a, b]) => [n, (q, v) => (v.ipBlockingEnabled === '1' ? range(a, b)(q) : null)])),
  },
  network: {
    // Everything goes in one request. Only the IPMI settings are edited here.
    fields: [s('netMode', { ...lock, opts: (e) => {
      const lom = (e.get('totalSharedLOMs') || '').trim();
      return [...((e.get('ameaPresent') || '').trim() === '1' ? ['0'] : []), ...(lom === '2' ? ['1', '2'] : lom === '4' ? ['1', '2', '3'] : [])];
    } }), c('netEnabled', lock), r('autoNeg', lock), r('netSpeed', lock), r('duplex', lock), x('nicMTU', lock), c('dnsEnabled', lock), x('hostname', lock), c('dhcpForDNSDomain', lock), x('dnsDomain', lock),
      c('v4Enabled', lock), c('v4DHCPEnabled', lock), ...['v4IPAddr', 'v4Gateway', 'v4NetMask'].map((n) => x(n, { ...lock, v4: true })), c('v4DHCPServers', lock), ...['v4DNS1', 'v4DNS2'].map((n) => x(n, { ...lock, v4: true })),
      c('v6Enabled', lock), c('v6DHCPEnabled', lock), x('v6Addr', { ...lock, v6: true }), x('v6Prefix', lock), x('v6Gateway', { ...lock, v6: true }), c('v6DHCPServers', lock), ...['v6DNS1', 'v6DNS2'].map((n) => x(n, { ...lock, v6: true })),
      c('ipmiLAN'), s('ipmiMinPriv'), x('ipmiKey', { secret: true, hex: true }), c('vlan', lock), x('vlanID', lock), x('vlanPriority', lock), hid('scEnabled')],
    // What the original page switches off by itself before it sends.
    fix: (v, e) => {
      if (v.netMode !== '0') v.autoNeg = '1';
      if (v.v4DHCPEnabled !== '1') v.v4DHCPServers = '0';
      if (v.v6DHCPEnabled !== '1') v.v6DHCPServers = '0';
      if (v.netEnabled !== '1' || (v.v4DHCPEnabled !== '1' && v.v6DHCPEnabled !== '1')) v.dhcpForDNSDomain = '0';
    },
    off: (v) => (v.netEnabled !== '1' || SMART(v) ? ['ipmiLAN', 'ipmiMinPriv', 'ipmiKey'] : []),
    check: { ipmiKey: (q) => (/^([\dA-Fa-f]{2}){0,20}$/.test(q) ? null : 'Enter an even number of hexadecimal digits, 40 at most.') },
    confirm: (v, b) => [b.ipmiLAN === '0' && v.ipmiLAN === '1' && 'IPMI over LAN lets any machine on the network try to log in, and protects passwords poorly.',
      'The network interface of the iDRAC may restart: its addresses are sent again, unchanged.'],
  },
  lpefdest: {
    fields: [x('snmpCommunity', { secret: true }), ...four.flatMap((i) => [f('raw')(`snmpTrapIP${i}`, { v4: true }), c(`snmpTrapDest${i}Ena`)]), ...four.flatMap((i) => [x(`snmpV6TrapIP${i}`, { v6: true }), c(`snmpV6TrapDest${i}Ena`)])],
    check: Object.fromEntries(four.flatMap((i) => [
      [`snmpTrapIP${i}`, (q, v) => (isV4(q) || (v[`snmpTrapDest${i}Ena`] !== '1' && ['', '0.0.0.0'].includes(q)) ? null : 'Enter an IPv4 address.')],
      [`snmpV6TrapIP${i}`, (q, v) => (isV6(q) || (v[`snmpV6TrapDest${i}Ena`] !== '1' && q === '') ? null : 'Enter an IPv6 address.')]])),
    // A test trap goes to the saved destination: the original page only checks the line that is shown. arg: 1-4 IPv4, 5-8 IPv6.
    names: ['sendSNMPtrap'],
    actions: { test: { right: 128, own: true, answers: ['testStatus'], build: (v, arg) => `sendSNMPtrap(${arg})`, say: 'Test trap sent.',
      check: (v, arg) => { const i = ((arg - 1) % 4) + 1, six = arg > 4, on = v[`snmp${six ? 'V6' : ''}TrapDest${i}Ena`] === '1', ip = v[`snmp${six ? 'V6' : ''}TrapIP${i}`] ?? '';
        if (six && !on) return 'This destination is disabled.';
        return on && !(six ? isV6(ip) : isV4(ip)) ? `Enter an IPv${six ? 6 : 4} address.` : null; } } },
  },
  lpefemail: {
    fields: [x('pm_str_email_server_address'), ...four.flatMap((i) => [c(`pm_bool_email_alert${i}_enabled`), x(`pm_str_email_alert${i}_destination`), x(`pm_str_email_alert${i}_body`)])],
    check: Object.fromEntries(four.flatMap((i) => [
      [`pm_str_email_alert${i}_destination`, (q, v) => (isEmail(q) || (q === '' && v[`pm_bool_email_alert${i}_enabled`] !== '1') ? null : 'Enter an e-mail address.')],
      [`pm_str_email_alert${i}_body`, ascii]])),
    // A test e-mail to the address and description shown, saved or not; the third value is fixed. testStatus 1: sent.
    names: ['sendmail'],
    actions: { test: { right: 128, own: true, answers: ['testStatus'], say: 'Test e-mail sent.',
      build: (v, arg) => `sendmail(${esc(v[`pm_str_email_alert${arg}_destination`] ?? '')},${esc(v[`pm_str_email_alert${arg}_body`] ?? '')},iDRAC%20Test%20Email%20Message)`,
      after: (a) => (a.get('testStatus') !== '1' ? 'The iDRAC could not send the e-mail.' : null) } },
  },
  listpef: {
    fields: (a) => [r('setAllPEFalerts', { get: 'PEFglobal', of: (q) => (q === null ? null : q.trim() === '1' ? '1' : '0') }), ...a.list('pefdata', 'pefElement').flatMap((e) => {
      const n = (e.get('PEFNumber') || '').trim(), act = e.get('PEFAction'), al = e.get('PEFAlert'), bits = +act;
      return [r(`act.${n}`, { value: !/^\d+$/.test(act || '') ? null : bits === 0 ? '0' : bits & 2 ? '2' : bits & 8 ? '8' : bits & 4 ? '4' : null, label: e.get('PEFName') }),
        c(`alert.${n}`, { value: al === null ? null : al.trim() === '1' ? '1' : '0', label: e.get('PEFName') })];
    })],
    build: (v, fields) => `setAllPEFalerts:${v.setAllPEFalerts},setPEF(${fields.filter((q) => q.n.startsWith('act.')).map((q) => { const n = q.n.slice(4); return `${n},${v[q.n]},${v[`alert.${n}`]}`; }).join()})`,
  },
  vkvmconfig: {
    fields: [c('kvmEnabled'), s('kvmMaxSessions'), x('kvmPort', lock), c('kvmEncEnabled', { enc: true }), c('localVideo'), s('kvmPluginType'), c('vmEncEnabled', { enc: true }), c('vmFloppyEmul'), s('vmAttachStatus'), c('bootonceEnabled'), x('kvmPort', lock)],
    off: (v) => (v.kvmEnabled === '1' ? [] : ['kvmMaxSessions', 'kvmEncEnabled', 'localVideo', 'kvmPluginType']),
    confirm: (v, b) => [b.kvmEnabled === '1' && v.kvmEnabled === '0' && 'The virtual console will be closed and refused until it is enabled again.'],
    // The attach state: the original page reads the state of the vFlash again, and cuts a remote file share first.
    before: async (v, b, get) => {
      if (v.vmAttachStatus === b.vmAttachStatus) return {};
      const a = await get(['kvmEnabled', 'vfkEnable', 'remoteFileshrStatus']);
      if (v.vmAttachStatus === '0' && a.get('remoteFileshrStatus') !== '0') return { stop: 'A remote file share may be connected: disconnect it first.' };
      return { ask: a.get('vfkEnable') === '0' ? [] : ['An active vFlash session will be cut for a moment.'] };
    },
  },
  // Actions (act): buttons that send one request of their own, as the original page does; asked first when
  // the server loses something. poll: read again every 2 s while the name answers 1, 60 s at most.
  remotefileshr: {
    fields: [x('remoteFileshrUser'), x('remoteFileshrPwd', { secret: true }), x('remoteFileshrImage'), act_('remoteFileshrAction')],
    check: { remoteFileshrUser: (q) => (q.length > 40 ? 'At most 40 characters.' : ascii(q)), remoteFileshrPwd: (q) => (q.length > 40 ? 'At most 40 characters.' : /["',<>;]/.test(q) ? 'Quotes and , < > ; cannot be used here.' : ascii(q)),
      remoteFileshrImage: ascii },
    noApply: true,
    actions: {
      connect: { build: (v) => `remoteFileshrUser:${esc(v.remoteFileshrUser)},remoteFileshrPwd:${esc(v.remoteFileshrPwd)},remoteFileshrImage:${esc(v.remoteFileshrImage)},remoteFileshrAction:1`,
        check: (v) => (v.remoteFileshrImage.trim() ? null : 'Enter the path of the image.'), after: (a) => (+(a.get('remoteFileshrActionStatus') ?? 0) < 0 ? 'The iDRAC could not connect the share.' : null) },
      disconnect: { build: (v) => `remoteFileshrUser:${esc(v.remoteFileshrUser)},remoteFileshrPwd:${esc(v.remoteFileshrPwd)},remoteFileshrImage:${esc(v.remoteFileshrImage)},remoteFileshrAction:0`,
        confirm: () => ['The server sees the image unplugged: anything it is reading from it fails.'], poll: 'remoteFileshrDisconnectStatus' },
    },
  },
  vflash: {
    right: 64,
    fields: [c('vfkSDEnable'), act_('vfkSDInitialize')],
    unsent: () => ['vfkSDInitialize'], build: (v) => `vfkSDEnable:${v.vfkSDEnable}`,
    actions: { initialise: { build: () => 'vfkSDInitialize:1', confirm: () => ['Every partition of the SD card is erased.'], off: (v, b) => b.vfkSDEnable !== '1' } },
  },
  vflashcreate: {
    right: 64,
    fields: [s('vfkPartID', { value: '' }), f('raw')('vfkPartLabel', { value: '' }), s('vfkPartEmu', { value: '2' }), f('raw')('vfkPartSize', { value: '' }), act_('vfkEmptPartCreate')],
    fix: (v) => { v.vfkPartLabel = v.vfkPartLabel.toUpperCase(); },
    check: { vfkPartLabel: (q) => (/^[A-Za-z0-9]{1,6}$/.test(q) ? null : 'From 1 to 6 letters or digits.'), vfkPartSize: range(1, 4096) },
    build: (v) => `vfkPartID:${v.vfkPartID},vfkPartLabel:${v.vfkPartLabel},vfkPartEmu:${v.vfkPartEmu},vfkPartSize:${num(v.vfkPartSize)},vfkEmptPartCreate:1`,
    noRead: true, after: (v, a) => (![null, '0'].includes(a.get('vfkLibStatus')) ? 'The SD card refused the partition.' : null),
  },
  vflashformat: {
    right: 64,
    fields: [s('vfkPartID', { value: '' }), s('vfkPartFormatType', { value: '4' }), act_('vfkPartFormat')],
    build: (v) => `vfkPartID:${v.vfkPartID},vfkPartFormatType:${v.vfkPartFormatType},vfkPartFormat:1`,
    confirm: () => ['Everything on the partition is erased.'], noRead: true,
    after: (v, a) => (![null, '0'].includes(a.get('vfkLibStatus')) ? 'The SD card refused to format the partition.' : null),
  },
  vflashmanage: {
    // Read only and attached, per partition: one request per kind, in the order of the original page, each with the
    // partitions that changed as a bit mask and a trailing comma. A job is followed until it ends; 48: ask again.
    right: 64, names: ['vfkPartDetach', 'vfkPartReadOnly', 'vfkPartReadWrite', 'vfkPartAttach', 'vfkPartDelete'],
    fields: (a) => vfkParts(a).flatMap((p) => {
      const n = p.get('vfkPartID'), busy = /^[1-6]$/.test(p.get('vfkPartStatus') || ''), on = p.get('vfkPartAttach') === '1';
      return [c(`ro.${n}`, { local: true, value: p.get('vfkPartProt') === '1' ? '1' : '0', label: `${n}: Read only`, fixed: busy || p.get('vfkPartEmu') === '0' || on || a.get('vfkWriteProtected') === '1' }),
        c(`at.${n}`, { local: true, value: on ? '1' : '0', label: `${n}: Attached`, fixed: busy })];
    }),
    block: (v, e) => !vfkReady(e),
    confirm: (v, b) => [Object.keys(v).some((k) => k.startsWith('at.') && v[k] !== b[k]) && 'An active virtual media session is cut for a moment.'],
    run: async (v, b, io) => {
      const mask = (pre, to) => Object.keys(v).filter((k) => k.startsWith(pre) && v[k] !== b[k] && v[k] === to).reduce((m, k) => m + 2 ** (+k.slice(pre.length) - 1), 0);
      const steps = [['vfkPartDetach', mask('at.', '0'), 'Detach'], ['vfkPartReadOnly', mask('ro.', '1'), 'Read only'], ['vfkPartReadWrite', mask('ro.', '0'), 'Read-write'], ['vfkPartAttach', mask('at.', '1'), 'Attach']];
      const errs = []; let done = 0;
      try {
        for (const [n, m, label] of steps.filter((x) => x[1] > 0)) {
          let a;
          for (let i = 0; ; i++) { a = await io.set(`${n}:${m},`, { answers: ['vfkJobId'] }); if (a.get('vfkLibStatus') !== '48' || +(a.get('vfkJobId') || 0) > 0 || i >= 30) break; await io.wait(2000); }
          done++;
          let code = +(a.get('vfkLibStatus') || 0); const job = +(a.get('vfkJobId') || 0);
          if (job > 0) for (let i = 0; i < 900; i++) { await io.wait(2000); code = +((await io.get([`vfkJobId(${job})`])).get('vfkPartStsCompletionCode') || 0); if (code !== 26) break; }
          if (code !== 0) errs.push([label, vfkError(code)]);
        }
      } catch (e) { e.partly = done > 0; throw e; }
      return errs.length ? ['The SD card refused some changes:', ...errs] : null;
    },
    noCompare: true,
    actions: { delete: { build: (v, arg) => `vfkPartDelete:${arg}`, own: true, check: (v, arg) => (/^\d{1,2}$/.test(String(arg)) ? null : 'There is no such partition.'),
      confirm: () => ['The partition and everything on it are deleted.'], after: (a) => (['0', null].includes(a.get('vfkLibStatus')) ? null : vfkError(+a.get('vfkLibStatus'))) } },
  },
  useredit: {
    // Not a set: a POST of /chuser, body user=(id,enabled,name,privileges,password,lanPriv,serialPriv,sol), name and password
    // escaped as escapeStr does, nothing else. A user without a name is a new one: a password is needed.
    right: 4,
    fields: (a, e) => {
      const u = userOf(a, e.param); if (!u) return [];
      const g = (n) => (u.get(n) || '').trim(), priv = +g('privileges') || 0, name = (u.get('name') || '').replace(/%([\dA-Fa-f]{2})/g, (m, x) => (/%A7/i.test(u.get('name')) ? String.fromCharCode(parseInt(x, 16)) : m));
      return [c('u.enabled', { local: true, value: g('enabled') === '1' ? '1' : '0' }), x('u.name', { local: true, value: name }), c('u.chpw', { local: true, value: '0' }),
        x('u.pw', { local: true, value: '', secret: true }), x('u.pw2', { local: true, value: '', secret: true }), s('u.lan', { local: true, value: g('lanPriv') }), s('u.serial', { local: true, value: g('serialPriv') }),
        c('u.sol', { local: true, value: g('solEnabled') === '1' ? '1' : '0' }), loc('u.role', { value: ROLE_OF[priv] ?? '' }),
        ...[...Array(9).keys()].map((b) => c(`u.p${b}`, { local: true, value: (priv >> b) & 1 ? '1' : '0' }))];
    },
    off: (v, e) => { const fresh = isNew(e); return [...(fresh ? ['u.chpw'] : []), ...(!fresh && v['u.chpw'] !== '1' ? ['u.pw', 'u.pw2'] : [])]; },
    // The role sets the boxes; the boxes show the role, or none of the four.
    edit: (now, k) => {
      if (k === 'u.role' && ROLE_OF[now['u.role']] !== undefined) for (let b = 0; b < 9; b++) now[`u.p${b}`] = (+now['u.role'] >> b) & 1 ? '1' : '0';
      if (/^u\.p\d$/.test(k)) now['u.role'] = ROLE_OF[userPrivs(now)] ?? '';
      if (k === 'u.chpw' && now['u.chpw'] !== '1') now['u.pw'] = now['u.pw2'] = '';
    },
    check: {
      'u.name': (q, v, e) => {
        const n = userName(v, e);
        if (!n) return 'Enter a user name.';
        if (/[/\\@."]/.test(n)) return 'A user name cannot have / \\ @ . or ".';
        if (!/^[a-zA-Z0-9 =\-_+~`!#$%^&*(){}[\]|\\;:"'<>,.?\u00a7]*$/.test(n)) return 'Only letters, digits, spaces and the symbols of the keyboard can be used here.';
        if (/^ | $/.test(n)) return 'A user name cannot begin or end with a space.';
        if (e.a?.list(null, 'user').some((x) => !['1', e.param].includes((x.get('id') || '').trim()) && x.get('name') === n)) return 'Another user has this name.';
        return n.length > 16 ? 'At most 16 characters.' : null;
      },
      'u.pw': (q, v, e) => (!pwNeeded(v, e) ? null : !q || !v['u.pw2'] ? 'Enter the new password twice.' : !/^[a-zA-Z0-9 /=\-_+~`!@#$%^&*(){}[\]|\\;:"'<>,.?\u00a7]*$/.test(q) ? 'Only letters, digits, spaces and the symbols of the keyboard can be used here.' : q.length > 20 ? 'At most 20 characters.' : null),
      'u.pw2': (q, v, e) => (pwNeeded(v, e) && q && v['u.pw'] && q !== v['u.pw'] ? 'The two passwords differ.' : null),
    },
    unsent: () => ['u.name', 'u.pw', 'u.pw2', 'u.chpw', 'u.role'],
    run: async (v, b, io, e) => {
      const p = userPrivs(v), pw = pwNeeded(v, e) ? v['u.pw'] : '';
      await io.chuser(`user=(${e.param},${v['u.enabled']},${atEsc(userName(v, e))},${p === 0 ? '000000000' : p},${atEsc(pw)},${v['u.lan']},${v['u.serial']},${v['u.sol']})`);
      return null;
    },
  },
  ldapmgmt: {
    // The wizard of generic LDAP (ldapmgmt.html): on Finish, the server address, the search filter and the five group names one by
    // one, then all the rest in the order of the original page, the port last. A request that is refused does not stop the
    // others, as there; the outcome says which. Text is trimmed (not the bind password) and escaped as encodeSetValue does.
    fields: (a) => [c('gl.on', { local: true, get: 'xLDAPEnableMode', of: (r) => (r === null ? null : r.trim() === '3' ? '1' : '0') }), loc('gl.mode', { get: 'xLDAPEnableMode', of: (r) => (r === null ? null : r.trim()) }),
      c('xGLNameSearchEnabled'), x('xGLServer'), x('xGLServerPort'), x('xGLBindDN'), x('xGLBindPwd', { secret: true }), x('xGLBaseDN'), x('xGLUserLogin'), x('xGLGroupMem'), x('xGLSearchFilter'),
      c('xGLCertValidationEnabled'), fileField('gl.cafile'), loc('gl.ca', { get: 'ad_certificate', of: (r) => (r && /\S/.test(r) ? '1' : '0') }), ...groupFields('xGLGroup', a)],
    // Step 1: the CA certificate, sent alone (the original posts the whole wizard, of which upload.esp only reads the file).
    actions: { upca: { right: 2, own: true, keep: true, say: 'Upload complete.', check: (v, arg, e) => (e.file('gl.cafile') ? null : NO_FILE),
      run: (v, arg, io, e) => upload(io, 'upload', [['serverADCACertificate', e.file('gl.cafile')]]) } },
    names: ['LDAPEnableMode', 'xGLNameSearchEnabled', 'xGLServer', 'xGLServerPort', 'xGLBindDN', 'xGLBindPwd', 'xGLBaseDN', 'xGLUserLogin', 'xGLGroupMem', 'xGLSearchFilter', 'xGLCertValidationEnabled',
      ...[1, 2, 3, 4, 5].flatMap((i) => [`xGLGroup${i}Name`, `xGLGroup${i}Priv`])],
    always: true, go: () => 'ldapsummary', edit: groupEdit,
    check: {
      xGLServer: (q) => (q === '' ? 'Enter at least one LDAP server address.' : q.split(',').map(trimmed).map((y) => longOr(y, 1024, false)).find(Boolean) || null),
      xGLServerPort: (q) => { const n = dellPort(q); return /^\d+$/.test(n) && +n >= 1 && +n <= 65535 ? null : 'Enter a port from 1 to 65535 (0x1 to 0xFFFF).'; },
      xGLBindDN: (q) => longOr(q, 254, true), xGLBindPwd: (q) => longOr(q, 254, true),
      xGLBaseDN: (q) => (q === '' ? 'Enter the base DN to search.' : longOr(q, 254, true)),
      xGLUserLogin: (q) => longOr(trimmed(q), 254, false), xGLGroupMem: (q) => longOr(trimmed(q), 254, false),
      xGLSearchFilter: (q) => longOr(q, 1024, true),
      ...Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`xGLGroup${i}Name`, (q) => longOr(q, 1024, true)])),
    },
    // Step 1: certificate validation needs a CA certificate. Step 2: the common settings (the checks above).
    step: (i, v) => (i === 0 && v.xGLCertValidationEnabled === '1' && v['gl.ca'] !== '1' ? 'Certificate validation needs a CA certificate: upload one first.' : null),
    whole: (v) => {
      const named = [1, 2, 3, 4, 5].filter((i) => v[`xGLGroup${i}Name`]);
      return !named.length ? 'Configure at least one role group.' : !named.some((i) => groupPriv(v, 'xGLGroup', i) > 0) ? 'At least one role group must give access to the iDRAC.' : null;
    },
    unsent: () => ['gl.on', 'gl.mode', 'gl.ca', 'gl.cafile', ...[1, 2, 3, 4, 5].flatMap((i) => [`xGLGroup${i}Priv.role`, ...[...Array(9).keys()].map((b) => `xGLGroup${i}Priv.b${b}`)])],
    run: async (v, b, io) => {
      const t1 = (n) => `${n}:${esc(trimmed(v[n]))}`, bad = [];
      const rest = [`LDAPEnableMode:${v['gl.on'] === '1' ? 3 : v['gl.mode'] === '2' ? 2 : 1}`, `xGLNameSearchEnabled:${v.xGLNameSearchEnabled}`, ...['xGLBaseDN', 'xGLUserLogin', 'xGLGroupMem', 'xGLBindDN'].map(t1),
        `xGLBindPwd:${esc(v.xGLBindPwd)}`, `xGLCertValidationEnabled:${v.xGLCertValidationEnabled}`, ...[1, 2, 3, 4, 5].map((i) => `xGLGroup${i}Priv:${groupPriv(v, 'xGLGroup', i)}`), `xGLServerPort:${dellPort(trimmed(v.xGLServerPort))}`].join();
      for (const q of [...['xGLServer', 'xGLSearchFilter', ...[1, 2, 3, 4, 5].map((i) => `xGLGroup${i}Name`)].map(t1), rest]) {
        try { await io.set(q); } catch (e) { if (e.code !== 'server') { e.partly = true; throw e; } bad.push(q.slice(0, q.indexOf(':'))); }
      }
      return bad.length ? ['The iDRAC refused some settings:', ...bad] : null;
    },
  },
  admgmt: {
    // The wizard of Active Directory (admgmt.html): on Finish, one request with every field of the page in its order. The 40
    // user domains come from the list, compacted, not escaped; names that have no form element there (ad_certificate and the
    // three radio pairs) are sent empty in the list, then the pairs again with their value at the end. Dell's page fills
    // those empty slots with what is left of the domain list, which is empty unless all 40 domains are used: here they stay
    // empty (docs/web-forms.md).
    fields: (a) => [c('ADCertValidationEnabled'), fileField('ad.cafile'), fileField('ad.keytab'), loc('ad.ca', { get: 'ad_certificate', of: (r) => (r && /\S/.test(r) ? '1' : '0') }),
      c('ad.on', { local: true, get: 'LDAPEnableMode', of: (r) => (r === null ? null : r.trim() === '2' ? '1' : '0') }), loc('ad.mode', { get: 'LDAPEnableMode', of: (r) => (r === null ? null : r.trim()) }),
      c('SSOEnabled'), loc('ad.domains', { value: AD_DOMAINS.map((n) => a.raw(n) ?? '').filter((d) => d !== '').join('\n') }), x('ADTimeOut'),
      r('cfgADDcSRVLookupEnable'), r('cfgADDcSRVLookupbyUserdomain'), x('cfgADDcSRVLookupDomainName'), x('ADDomainServer'), x('ADDomainServer2'), x('ADDomainServer3'),
      r('ADExtendedSchemaEnabled', { of: (q) => (q === null ? null : q.trim() === '1' ? '1' : '2') }), x('ADDracName'), x('ADDracDomain'),
      r('cfgADGcSRVLookupEnable'), x('cfgADRootDomain'), x('ADGlobalCatalogDomain'), x('ADGlobalCatalogDomain2'), x('ADGlobalCatalogDomain3'),
      ...groupFields('ADGroup', a), ...[1, 2, 3, 4, 5].map((i) => x(`ADGroup${i}Domain`))],
    // Step 1: the CA certificate and the keytab, each sent alone (the original posts its whole form, of which upload.esp only
    // reads the file).
    actions: { upca: { right: 2, own: true, keep: true, say: 'Upload complete.', check: (v, arg, e) => (e.file('ad.cafile') ? null : NO_FILE),
      run: (v, arg, io, e) => upload(io, 'upload', [['serverADCACertificate', e.file('ad.cafile')]]) },
    upkeytab: { right: 2, own: true, keep: true, say: 'Upload complete.', check: (v, arg, e) => (e.file('ad.keytab') ? null : NO_FILE),
      run: (v, arg, io, e) => upload(io, 'upload', [['krbKeytab', e.file('ad.keytab')]]) } },
    names: ['LDAPEnableMode', 'SSOEnabled', 'ADExtendedSchemaEnabled', ...AD_DOMAINS, 'ADTimeOut', 'ADDomainServer', 'ADDomainServer2', 'ADDomainServer3', 'ADCertValidationEnabled', 'ad_certificate',
      'ADDracName', 'ADDracDomain', 'ADGlobalCatalogDomain', 'ADGlobalCatalogDomain2', 'ADGlobalCatalogDomain3', ...[1, 2, 3, 4, 5].flatMap((i) => [`ADGroup${i}Name`, `ADGroup${i}Domain`, `ADGroup${i}Priv`]),
      'cfgADDcSRVLookupEnable', 'cfgADDcSRVLookupbyUserdomain', 'cfgADDcSRVLookupDomainName', 'cfgADGcSRVLookupEnable', 'cfgADRootDomain'],
    always: true, go: () => 'adsummary', edit: groupEdit,
    off: (v) => [...(v.cfgADDcSRVLookupEnable === '1' ? ['ADDomainServer', 'ADDomainServer2', 'ADDomainServer3'] : ['cfgADDcSRVLookupbyUserdomain', 'cfgADDcSRVLookupDomainName']),
      ...(v.cfgADDcSRVLookupEnable === '1' && v.cfgADDcSRVLookupbyUserdomain === '1' ? ['cfgADDcSRVLookupDomainName'] : []),
      ...(v.cfgADGcSRVLookupEnable === '1' ? ['ADGlobalCatalogDomain', 'ADGlobalCatalogDomain2', 'ADGlobalCatalogDomain3'] : ['cfgADRootDomain'])],
    check: {
      'ad.domains': (q) => { const l = adDomains(q); return l.length > 40 ? 'At most 40 domains.' : l.map((d) => longOr(d, 255, false)).find(Boolean) || null; },
      ADTimeOut: (q) => (/^\d+$/.test(q) && +q >= 15 && +q <= 300 ? null : 'Enter a number from 15 to 300.'),
      cfgADDcSRVLookupDomainName: (q, v) => (v.cfgADDcSRVLookupEnable !== '1' || v.cfgADDcSRVLookupbyUserdomain === '1' ? null : q === '' ? 'Enter the domain to look up.' : longOr(q, 255, false)),
      ...Object.fromEntries(['', '2', '3'].map((i) => [`ADDomainServer${i}`, (q, v) => (v.cfgADDcSRVLookupEnable === '1' || q === '' ? null : !adHost(q) ? 'Enter a host name, an IPv4 or an IPv6 address.' : longOr(q, 255, false))])),
      ...Object.fromEntries(['', '2', '3'].map((i) => [`ADGlobalCatalogDomain${i}`, (q, v) => (v.ADExtendedSchemaEnabled === '1' || v.cfgADGcSRVLookupEnable === '1' ? null : longOr(q, 255, false))])),
      cfgADRootDomain: (q, v) => (v.ADExtendedSchemaEnabled === '1' || v.cfgADGcSRVLookupEnable !== '1' ? null : q === '' ? 'Enter the root domain name.' : longOr(q, 255, false)),
      ADDracName: (q, v) => (v.ADExtendedSchemaEnabled !== '1' ? null : q === '' ? 'Enter the iDRAC name.' : longOr(q, 235, false)),
      ADDracDomain: (q, v) => (v.ADExtendedSchemaEnabled !== '1' ? null : q === '' ? 'Enter the iDRAC domain name.' : longOr(q, 255, false)),
    },
    // Next: step 1, certificate validation needs a CA certificate; step 2, at least one domain controller when they are
    // given; a role group (its own step), as the Apply of its page: name, then a domain, which it must have.
    step: (i, v, e, base) => {
      if (i === 0) return v.ADCertValidationEnabled === '1' && v['ad.ca'] !== '1' ? 'Certificate validation needs a CA certificate: upload one first.' : null;
      if (i === 1) return v.cfgADDcSRVLookupEnable !== '1' && !['', '2', '3'].some((n) => v[`ADDomainServer${n}`]) ? 'Enter at least one domain controller address.' : null;
      const g = i - 4; if (g < 1 || g > 5 || !Object.keys(v).some((k) => k.startsWith(`ADGroup${g}`) && v[k] !== base?.[k])) return null;
      return longOr(v[`ADGroup${g}Name`], 255, true) || (v[`ADGroup${g}Domain`] === '' ? `Enter the domain of role group ${g}.` : longOr(v[`ADGroup${g}Domain`], 255, false));
    },
    // Finish, standard schema: the role groups are checked only when the global catalog servers are given, as there.
    whole: (v) => {
      if (v.cfgADDcSRVLookupEnable !== '1' && !['', '2', '3'].some((n) => v[`ADDomainServer${n}`])) return 'Enter at least one domain controller address.';
      if (v.ADExtendedSchemaEnabled === '1' || v.cfgADGcSRVLookupEnable === '1') return null;
      const named = [1, 2, 3, 4, 5].filter((i) => v[`ADGroup${i}Name`]);
      if (!named.length) return 'Configure at least one role group.';
      for (const i of [1, 2, 3, 4, 5]) {
        const bad = v[`ADGroup${i}Name`] ? longOr(v[`ADGroup${i}Name`], 255, true) || (v[`ADGroup${i}Domain`] === '' ? `Enter the domain of role group ${i}.` : v[`ADGroup${i}Domain`].length > 255 ? 'At most 255 characters.' : null)
          : v[`ADGroup${i}Domain`] !== '' ? `Role group ${i} has a domain but no name.` : null;
        if (bad) return bad;
      }
      return null;
    },
    confirm: (v) => (v.ADExtendedSchemaEnabled !== '1' && v.cfgADGcSRVLookupEnable !== '1' && !['', '2', '3'].some((n) => v[`ADGlobalCatalogDomain${n}`])
      ? ['No global catalog server is given: one is needed when the role groups and the users are in different domains, and only universal groups can then be used.'] : []),
    unsent: () => ['ad.on', 'ad.mode', 'ad.ca', 'ad.cafile', 'ad.keytab', 'ad.domains', ...[1, 2, 3, 4, 5].flatMap((i) => [`ADGroup${i}Priv.role`, ...[...Array(9).keys()].map((b) => `ADGroup${i}Priv.b${b}`)])],
    run: async (v, b, io) => {
      const t = (n) => `${n}:${esc(v[n])}`, d = adDomainSlots(v['ad.domains']);
      const q = [`LDAPEnableMode:${v['ad.on'] === '1' ? 2 : v['ad.mode'] === '3' ? 3 : 1}`, `SSOEnabled:${v.SSOEnabled}`, `ADExtendedSchemaEnabled:${v.ADExtendedSchemaEnabled === '1' ? 1 : 2}`,
        ...AD_DOMAINS.map((n, i) => `${n}:${encodeURIComponent(d[i])}`), ...['ADTimeOut', 'ADDomainServer', 'ADDomainServer2', 'ADDomainServer3'].map(t), `ADCertValidationEnabled:${v.ADCertValidationEnabled}`, 'ad_certificate:',
        ...['ADDracName', 'ADDracDomain', 'ADGlobalCatalogDomain', 'ADGlobalCatalogDomain2', 'ADGlobalCatalogDomain3'].map(t), ...[1, 2, 3, 4, 5].flatMap((i) => [t(`ADGroup${i}Name`), t(`ADGroup${i}Domain`), `ADGroup${i}Priv:${groupPriv(v, 'ADGroup', i)}`]),
        'cfgADDcSRVLookupEnable:', 'cfgADDcSRVLookupbyUserdomain:', t('cfgADDcSRVLookupDomainName'), 'cfgADGcSRVLookupEnable:', t('cfgADRootDomain'),
        `cfgADDcSRVLookupEnable:${v.cfgADDcSRVLookupEnable === '1' ? 1 : 0}`, `cfgADDcSRVLookupbyUserdomain:${v.cfgADDcSRVLookupbyUserdomain === '1' ? 1 : 0}`, `cfgADGcSRVLookupEnable:${v.cfgADGcSRVLookupEnable === '1' ? 1 : 0}`].join();
      await io.set(q);
      return null;
    },
  },
  usercert: uploadForm('userCertificate', { user: true, right: 4 }),
  userca: uploadForm('userCACertificate', { user: true, right: 4 }),
  // After the certificate, the original page sends an empty set, and its answer must be ok too.
  sslupload: uploadForm('serverSSLCertificate', { more: [['CertType', '2']], after: async (io) => { const a = await io.afterCert(); return a.get('statusMessage') ? ['Not saved.', uploadError(a.get('statusMessage'))] : null; } }),
  sshupload: {
    // Four keys, each a file or a pasted text; the file parts are always sent (empty when there is none), as by the browser.
    right: 4, always: true, noCompare: true, say: 'Upload complete.',
    fields: [1, 2, 3, 4].flatMap((i) => [loc(`sk.mode${i}`, { kind: 'radio', value: '0' }), fileField(`sk.file${i}`), loc(`sk.text${i}`, { value: '' })]),
    off: (v) => [1, 2, 3, 4].map((i) => (v[`sk.mode${i}`] === '1' ? `sk.file${i}` : `sk.text${i}`)),
    whole: (v, e) => ([1, 2, 3, 4].some((i) => e.file(`sk.file${i}`) || v[`sk.text${i}`]) ? null : 'Choose a file or paste a key.'),
    check: Object.fromEntries([1, 2, 3, 4].map((i) => [`sk.text${i}`, (q) => (q.length > 8192 ? 'At most 8192 characters.' : /^[\x20-\x7e\r\n]*$/.test(q) ? null : 'Only ASCII characters can be used here.')])),
    unsent: () => [1, 2, 3, 4].flatMap((i) => [`sk.mode${i}`, `sk.file${i}`, `sk.text${i}`]),
    run: async (v, b, io, e) => upload(io, 'sshkey_upload', [...PARTS, ['userId', e.param],
      ...[1, 2, 3, 4].flatMap((i) => [[`action${i}`, v[`sk.mode${i}`] === '1' ? '1' : '0'], [`file_usersshkey${i}`, e.file(`sk.file${i}`) || new File([], '')], [`text_usersshkey${i}`, v[`sk.text${i}`]]])]),
  },
  adtest: diagForm('adtest', true),
  ldaptest: diagForm('ldaptest', false),
  csr: {
    // Not a set: Dell's page goes to /bindata?set=serverCSR(...) and the browser saves the answer, a file. Here the same GET,
    // then the file is saved. The values are escaped by escapeStr, then percent-encoded; checked untrimmed, as there.
    fields: [x('commonName', { local: true }), x('orgName', { local: true }), x('orgUnit', { local: true }), x('locality', { local: true }), x('stateName', { local: true }),
      s('countryCode', { local: true }), x('email', { local: true })],
    noApply: true,
    check: { ...Object.fromEntries(['commonName', 'orgName', 'orgUnit', 'locality'].map((n) => [n, (q) => (!q.trim() || !/^[a-zA-Z0-9\-._ ]*$/.test(q) ? 'Enter a value: letters, digits, spaces and - . _ only.' : null)])),
      stateName: (q) => (!q.trim() || !/^[a-zA-Z0-9 ]*$/.test(q) ? 'Enter a value: letters, digits and spaces only.' : null),
      email: (q) => (q.trim() && !dellEmail(q) ? 'Enter an e-mail address.' : null),
      countryCode: (q) => (/^[A-Za-z]{2}$/.test(q) ? null : 'Choose a value.') },
    actions: { generate: { right: 2, check: (v) => (Object.values(v).some((x) => x === null) ? 'The iDRAC did not give every value that this page has to send.' : null), say: 'The request was saved as a file: send it to the certificate authority, then upload the certificate that it signs.',
      run: async (v, arg, io) => { const csr = await io.csr(['commonName', 'orgName', 'orgUnit', 'locality', 'stateName'].map((n) => encodeURIComponent(atEsc(v[n]))).concat(v.countryCode, encodeURIComponent(atEsc(v.email))).join()); io.save('csr.txt', csr); return null; } } },
  },
  firstboot: {
    fields: [c('vmBootOnce'), s('firstBootDevice')],
    fix: (v) => { if (+v.firstBootDevice > 16) v.vmBootOnce = '1'; },
    off: (v) => (+v.firstBootDevice > 16 ? ['vmBootOnce'] : []),
    // A vFlash partition is found again by its label just before.
    before: async (v, b, get, a) => {
      if (!(+v.firstBootDevice > 16)) return {};
      const parts = (q) => q.list(null, 'vfkPartition').filter((p) => p.get('vfkPartAttach') === '1'), id = (p) => String(+p.get('vfkPartID') + 16);
      const was = parts(a).find((p) => id(p) === v.firstBootDevice), now = was && parts(await get(['vfkListPartition'])).find((p) => p.get('vfkPartLabel') === was.get('vfkPartLabel'));
      return now ? { v: { ...v, firstBootDevice: id(now) } } : { stop: 'This vFlash partition is not there any more.' };
    },
    after: (v, answer) => (+v.firstBootDevice > 16 && ![null, '0'].includes(answer.get('vfkLibStatus')) ? 'The server did not take this boot device: it may not be ready yet.' : null),
  },
  powerbudget: {
    fields: [c('pbtEnabled'), x('pbThreshWatts', num_)],
    build: (v) => (v.pbtEnabled === '1' ? `pbtEnabled:1,pbThreshWatts:${esc(v.pbThreshWatts)}` : 'pbtEnabled:0,'),
    unsent: (v) => (v.pbtEnabled === '1' ? [] : ['pbThreshWatts']),
    off: (v) => (v.pbtEnabled === '1' ? [] : ['pbThreshWatts']),
    check: { pbThreshWatts: (q, v, e) => { if (v.pbtEnabled !== '1') return null; const min = +e.get('minPPCwatts'), max = +e.get('maxPPCwatts'); return /^(0|[1-9]\d*)$/.test(q) && +q >= min && +q <= max ? null : `Enter a number from ${min} to ${max}.`; } },
    derive: {
      of: 'pbThreshWatts',
      btu: { from: (w) => Math.round(w * 3.413), to: (q) => Math.round(q / 3.413) },
      pct: { from: (w, e) => { const a = +e.get('minPPCwatts'), b = +e.get('maxPPCwatts'); return b === a ? 0 : Math.round(((w - a) / (b - a)) * 100); },
        to: (q, e) => { const a = +e.get('minPPCwatts'), b = +e.get('maxPPCwatts'); return Math.round(((b - a) * q) / 100 + a); } },
    },
  },
  identify: {
    // Nothing is read: the page always opens unchecked, with 0, and can always be sent.
    fields: [c('IdentifyEnable', { value: '0' }), x('IdentifyTimeout', { value: '0', num: true })], noRead: true, always: true, anyone: true,
    fix: (v) => { if (v.IdentifyEnable !== '1') v.IdentifyTimeout = '0'; },
    off: (v) => (v.IdentifyEnable === '1' ? [] : ['IdentifyTimeout']),
    check: { IdentifyTimeout: (q, v) => (v.IdentifyEnable !== '1' || (/^\d+$/.test(q) && +q <= 255) ? null : 'Enter a number from 0 to 255.') },
  },
  // ---------------------------------------------------------------- pages whose only writes are buttons
  // right: the privilege bit that the original page asks for (top.CAN_..., session["..."]); 0: none. Default 2.
  sysSummary: {
    fields: [], noApply: true, names: ['pwState', 'iDracReset'],
    actions: {
      // On / off: the opposite of the state that was read; a cold boot only when it is on.
      power: { right: 16, build: (v, arg, e) => `pwState:${e.get('pwState') === '0' ? 1 : 0}`, confirm: () => [SERVER_CONTROL], off: (v, b, arg, e) => !['0', '1'].includes(e.get('pwState')) },
      cycle: { right: 16, build: () => 'pwState:2', confirm: () => [SERVER_CONTROL], off: (v, b, arg, e) => e.get('pwState') !== '1' },
      reset: RESET,
    },
  },
  // The firmware page (custom.js) sends these itself, in Dell's order; no form.
  fwupdate: { fields: [], noApply: true, names: ['fwUpdateState', 'fwUpdate', 'fwRollback'], actions: {} },
  diagnostics: { fields: [], noApply: true, right: 256, names: ['iDracReset'], actions: { reset: RESET } },
  sel: { fields: [], noApply: true, right: 8, names: ['clearSEL'], actions: { clear: { build: () => 'clearSEL:1', confirm: () => [CLEAR_LOG] } } },
  // The original page reads the log again 4.5 s later: the iDRAC writes that it was cleared.
  raclog: { fields: [], noApply: true, right: 8, names: ['clearRACLog'], actions: { clear: { build: () => 'clearRACLog:1', confirm: () => [CLEAR_LOG], wait: 4500 } } },
  lastcrash: { fields: [], noApply: true, right: 0, names: ['clearASR'], actions: { clear: { build: () => 'clearASR:0', confirm: () => ['The last crash screen is deleted.'] } } },
  powermonitor: {
    fields: [], noApply: true, names: ['resetEntity'],
    // arg: 1 the energy since the start time, 2 the peaks
    actions: { reset: { build: (v, arg) => `resetEntity:${arg === 2 ? 2 : 1}`, confirm: () => ['The reading starts again from now; the old value is lost.'] } },
  },
  // Dell's page offers to end any session that the iDRAC says can be ended (isKillable), without a question; here it asks.
  sessions: {
    fields: [], noApply: true, names: ['killSession'],
    actions: { kill: { build: (v, arg) => `killSession(${arg})`, check: (v, arg) => (/^\d{1,10}$/.test(String(arg)) ? null : 'This session has no number.'),
      confirm: () => ['The session is closed: its user is logged out, a console or virtual media of it is cut.'] } },
  },
  worknotes: {
    // Nothing is read: the field opens empty. The note is trimmed, then escaped twice, as by the original page.
    fields: [x('PutWorkNotes', { value: '' })], right: 0, noCompare: true,
    check: { PutWorkNotes: (q) => { const n = trimmed(q); return !n ? 'Enter a note.' : n.length > 50 ? 'At most 50 characters.' : !/^[\x20-\x7e]*$/.test(n) || n.includes('&') ? 'Only ASCII characters, except &, can be used here.' : null; } },
    build: (v) => `PutWorkNotes(${encodeURIComponent(atEsc(trimmed(v.PutWorkNotes)))})`,
  },
  powersupplies: {
    // 1: no redundancy, R: the highest mode of redundancyCapability. No privilege asked by the original page.
    fields: [s('psRedundancyPolicySet', { get: 'redundancyPolicy', of: (q) => (q === null || !/^\d+$/.test(q.trim()) ? null : (+q & 15) === 1 ? '1' : 'R'), opts: (e) => (single(capOf(e)) ? [capOf(e) === 1 ? '1' : 'R'] : ['1', 'R']) }),
      loc('redundancyCapability', { hidden: true })],
    right: 0, names: ['psRedundancyPolicySet'],
    hide: (e) => capOf(e) === 0 || (+(e.get('redundancyPolicy') ?? 0) & 15) === 0,
    block: (v, e) => single(capOf(e)),
    build: (v) => { const c = +v.redundancyCapability & 15; return `psRedundancyPolicySet:${v.psRedundancyPolicySet === '1' ? 1 : [8, 4, 2].find((b) => c & b) ?? 0}`; },
    confirm: (v, b) => [v.psRedundancyPolicySet === '1' && b.psRedundancyPolicySet !== '1' && 'Without redundancy, the loss of one power supply can stop the server: see the hardware manual of the system.'],
  },
  powercontrol: {
    // Dell's page: when the server is on, Power off is chosen and Power on is not offered; when it is off, only Power on.
    fields: [r('pwState', { of: (q) => (q === null ? null : q.trim() === '0' ? '1' : '0') })], right: 16, always: true, noCompare: true,
    check: { pwState: (q, v, e) => (e.get('pwState') === '0' ? (q === '1' ? null : 'Choose a value.') : ['0', '2', '3', '4', '5'].includes(q) ? null : 'Choose a value.') },
    confirm: () => [SERVER_CONTROL],
  },
  smartcard: {
    // Enabling it switches IPMI over LAN and the RAC serial off in the same request, unless the question is cancelled:
    // Dell's page then still sends scEnabled:0; here nothing is sent.
    fields: [s('scEnabled'), c('scCRLCheck')], names: ['ipmiLAN', 'racSerialEnabled'],
    build: (v) => `scEnabled:${v.scEnabled},scCRLCheck:${v.scCRLCheck}${v.scEnabled === '1' || v.scEnabled === '2' ? ',ipmiLAN:0,racSerialEnabled:0' : ''}`,
    confirm: (v) => [v.scEnabled === '1' && 'Smart card logon switches off SSH, Telnet, the serial port, IPMI over LAN and remote RACADM.',
      v.scEnabled === '2' && 'Smart card logon switches off SSH, Telnet, the serial port and IPMI over LAN.'],
  },
  dirservice: {
    // One of the two, or none: Dell's page sends 2, 3 or 1, then shows the summary of the one that was chosen.
    fields: [c('dir.ad', { local: true, get: 'LDAPEnableMode', of: (q) => (q === null ? null : q.trim() === '2' ? '1' : '0') }), c('dir.ldap', { local: true, get: 'LDAPEnableMode', of: (q) => (q === null ? null : q.trim() === '3' ? '1' : '0') })],
    names: ['LDAPEnableMode'],
    edit: (now, k) => { if (now[k] === '1') now[k === 'dir.ad' ? 'dir.ldap' : 'dir.ad'] = '0'; },
    build: (v) => `LDAPEnableMode:${v['dir.ad'] === '1' ? 2 : v['dir.ldap'] === '1' ? 3 : 1}`,
    go: (v) => (v['dir.ad'] === '1' ? 'adsummary' : v['dir.ldap'] === '1' ? 'ldapsummary' : null),
  },
  sshview: {
    // abcd: k at place k removes key k. Dell's page asks nothing; here the removal is confirmed. Empty keys cannot be ticked.
    fields: four.map((i) => c(`rmv.${i}`, { local: true, value: '0', label: `SSH key ${i}` })), names: ['user_sshkey_rmv_idx', 'user_sshkey_rmv'],
    off: (v, e) => four.filter((i) => !(e.get(`user_sshkey${i}`) || '').trim()).map((i) => `rmv.${i}`),
    build: (v, f, e) => `user_sshkey_rmv_idx:${e.param},user_sshkey_rmv:${four.map((i) => (v[`rmv.${i}`] === '1' ? i : 0)).join('')}`,
    confirm: (v) => [`${four.filter((i) => v[`rmv.${i}`] === '1').length} SSH key(s) are removed from this user.`], noCompare: true,
  },
};

// Names that a set may hold. api.js refuses any other.
export const WRITABLE = new Set(Object.values(FORMS).flatMap((q) => [...(typeof q.fields === 'function' ? [] : q.fields.filter((y) => !y.local).map((y) => y.n)), ...(q.names || [])]));
// The privilege bit of a form, of one of its actions: 0 for none.
export const rightOf = (def, act) => (act?.right ?? (def.anyone ? 0 : def.right ?? 2));

export const fieldsOf = (id, a, e) => { const q = FORMS[id].fields; return typeof q === 'function' ? q(a, e || {}) : q; };
const once = (fields) => fields.filter((q, i) => fields.findIndex((y) => y.n === q.n) === i);

// The values as the form of the original page would hold them. null: not answered.
export function baseOf(fields, a) {
  const out = {};
  for (const q of once(fields)) {
    if (q.value !== undefined) { out[q.n] = q.value; continue; }
    const raw = a.raw(q.get || q.n);
    if (q.of) out[q.n] = q.of(raw);
    else if (raw === null) out[q.n] = null;
    else if (q.kind === 'check') out[q.n] = ['', '0', ...(q.enc ? ['NONE'] : [])].includes(raw.trim()) ? '0' : '1';
    else out[q.n] = q.kind === 'select' || q.kind === 'radio' ? raw.trim() : raw.replace(/[\r\n]/g, '');
  }
  return out;
}

// Values that the original page could not send as they are: nothing is sent then.
export const missing = (fields, v, e) => once(fields).filter((q) => v[q.n] === null || (q.opts && !q.opts(e).includes(v[q.n]))).map((q) => q.n);

export function validate(id, fields, v, e) {
  const out = {}, off = new Set(FORMS[id].off?.(v, e) || []);
  for (const q of once(fields)) {
    if (q.lock || q.hidden || v[q.n] === null) continue;
    const bad = !wellFormed(v[q.n]) ? 'Only ASCII characters can be used here.' : FORMS[id].check?.[q.n]?.(v[q.n], v, e);
    if (bad) out[q.n] = bad;
    else if ((q.kind === 'select' || q.kind === 'radio') && !/^\w+$/.test(v[q.n]) && !off.has(q.n)) out[q.n] = 'Choose a value.';
  }
  return out;
}

export function build(id, fields, v, e) {
  for (const q of fields) if (v[q.n] === null || v[q.n] === undefined) throw new Error(`no value: ${q.n}`);
  if (FORMS[id].build) return FORMS[id].build(v, fields, e);
  return fields.map((q) => {
    const y = v[q.n];
    if (q.kind === 'raw' && !/^[\d.]*$/.test(y)) throw new Error(`not an address: ${q.n}`);
    if ((q.kind === 'select' || q.kind === 'radio') && !/^\w*$/.test(y)) throw new Error(`not a choice: ${q.n}`);
    return `${q.n}:${q.kind === 'text' ? esc(y) : y}`;
  }).join();
}

// Names whose value, read again, is not the one that was sent.
export function differences(id, fields, sent, read) {
  const skip = new Set(FORMS[id].unsent?.(sent) || []);
  const norm = (q, y) => (y === null || y === undefined ? null : q.num ? String(num(y.trim()) ?? y) : q.port ? String(portNum(y.trim()) ?? y) : q.hex ? y.toLowerCase()
    : q.v4 ? (y.trim() === '' ? '0.0.0.0' : y.trim()) : q.v6 ? canon6(y.trim() || '::') ?? y : y);
  return once(fields).filter((q) => !q.hidden && !skip.has(q.n) && norm(q, sent[q.n]) !== norm(q, read[q.n])).map((q) => q.n);
}
