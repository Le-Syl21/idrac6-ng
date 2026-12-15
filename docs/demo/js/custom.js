// The few drawings that are not a table of fields.
import { t } from './i18n.js';
import { F } from './fmt.js';
import { View, h, statusIcon, pageLink, why, ring } from './render.js';
import { portNum, diagOf } from './forms.js';
import { relayState, relayUrl, setRelayPort } from './relayport.js';

// ISO 3166 codes: the names come from the browser, in its language.
const COUNTRIES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR ST SV SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const parts = (a) => a.list(null, '*').filter((e) => [...e.root.children].some((c) => c.nodeName === 'vfkPartID'));

// --- server health: the worst sensor of each kind
const KINDS = [['41', 'Batteries', 'batteries'], ['4', 'Fans', 'fans', '256'], ['5', 'Intrusion', 'intrusion'], ['8', 'Power supplies', 'powersupplies', '257'],
  ['21', 'Removable flash media', 'flashmedia', '258'], ['1', 'Temperatures', 'temperatures'], ['2', 'Voltages', 'voltages']];
const RANK = { normal: 0, ok: 0, noncritical: 1, 'non-critical': 1, warning: 1, critical: 2, failed: 2 };
const typeOf = (a, id) => a.list(null, 'sensortype').find((s) => s.get('sensorid') === id) || null;
function worst(a, id, red) {
  const s = typeOf(a, id); if (!s) return null;
  let r = -1; const name = ['Normal', 'Warning', 'Critical'];
  for (const x of s.list(null, 'sensor')) r = Math.max(r, RANK[(x.get('sensorStatus') || '').toLowerCase()] ?? -1);
  const q = red && typeOf(a, red)?.get('reading')?.toLowerCase();
  if (q === 'lost') r = 2; else if (q === 'degraded') r = Math.max(r, 1);
  return name[r] || null;
}

function inventory(view, want, fw) {
  const a = view.a;
  if (a.get(fw ? 'SW_inv_Empty' : 'HW_inv_Empty') === '1' || !a.has(fw ? 'SWINVs' : 'HWINVs')) {
    const c = view.collect;
    if (c && fw) return h('p', { class: 'collect' }, t('The iDRAC is collecting the inventory.'));
    if (c) return h('div', { class: 'collect panel' }, ring(true), h('div', {}, h('p', {}, t('The iDRAC is collecting the inventory. This may take minutes: this page shows it when it is there.')),
      h('p', { class: 'foot' }, h('span', { id: 'collect-step' }, c.step), ' · ', h('span', { id: 'elapsed', role: 'timer', 'aria-label': t('Elapsed time') }, c.elapsed))), h('button', { class: 'btn plain', type: 'button', onclick: c.stop }, t('Stop')));
    return h('div', { class: 'collect' }, h('span', { role: 'status' }, t('The inventory is unavailable. Try again later.')), !fw && h('button', { class: 'btn plain', type: 'button', onclick: view.ctx.again }, t('Retry')));
  }
  return want;
}
const HW = [['DCIM_iDRACCardView', 'Remote access controller', [['Model', 'Model'], ['Firmware version', 'FirmwareVersion']]],
  ['DCIM_ControllerView', 'Storage controllers', [['Product', 'ProductName'], ['Firmware version', 'ControllerFirmwareVersion']]],
  ['DCIM_CPUView', 'Processors', [['Model', 'Model'], ['Manufacturer', 'Manufacturer']]],
  ['DCIM_MemoryView', 'Memory', [['Model', 'Model'], ['Size', 'Size'], ['Part number', 'PartNumber'], ['Speed', 'Speed']]],
  ['DCIM_PhysicalDiskView', 'Hard drives', [['Model', 'Model'], ['Manufacturer', 'Manufacturer'], ['Serial number', 'SerialNumber'], ['Size', 'SizeInBytes']]],
  ['DCIM_NICView', 'Network interfaces', [['Product', 'ProductName'], ['Permanent MAC address', 'PermanentMACAddress'], ['iSCSI MAC address', 'PermanentiSCSIMACAddress'], ['Current MAC address', 'CurrentMACAddress']]],
  ['DCIM_FCView', 'Fibre Channel cards', [['Description', 'Description'], ['Device name', 'DeviceName'], ['WWN', 'WWN'], ['WWPN', 'WWPN']]],
  ['DCIM_VideoView', 'Video', [['Description', 'Description'], ['Manufacturer', 'Manufacturer']]],
  ['DCIM_VFlashView', 'vFlash', [['Component', 'ComponentName'], ['Capacity', 'Capacity']]],
  ['DCIM_PowerSupplyView', 'Power supplies', [['Model', 'Model'], ['Manufacturer', 'Manufacturer'], ['Serial number', 'SerialNumber'], ['Part number', 'PartNumber'], ['Firmware version', 'FirmwareVersion']]]];
const FW = [['BIOS', ['BIOS']], ['Lifecycle Controller', ['Lifecycle_Controller']], ['OS driver pack', ['OS_Drivers', 'Drvr']],
  ...[1, 2, 3, 4].map((i) => [`NIC ${i}`, [`Embedded_${i}-1`]]), ['Diagnostics', ['DIAG', 'Diagnostic']]];

// --- graphs
const SVGNS = 'http://www.w3.org/2000/svg';
const g = (n, at, text) => { const e = document.createElementNS(SVGNS, n); for (const k in at) e.setAttribute(k, at[k]); if (text !== undefined) e.textContent = text; return e; };
const PERIOD = ['Last hour', 'Last day', 'Last 3 days', 'Last week'];
let period = 0;
function series(a) {
  const step = +a.get('powerInterval') || 1, start = +a.get('startTime') || 0;
  return a.list('powergraphdata', 'record').map((r, i) => { const [w, i10] = (r.root.textContent || '').split(',').map((x) => parseFloat(x));
    return { at: (start + i * step * 60) * 1000, w, a: i10 / 10 }; }).filter((p) => Number.isFinite(p.w) || Number.isFinite(p.a));
}
function graph(view, key, unit) {
  const s = series(view.a).filter((p) => Number.isFinite(p[key]));
  if (!s.length) return h('p', { role: 'status' }, t('No data.'));
  const W = 720, H = 240, L = 52, B = 34, cap = key === 'w' ? +view.a.get('pbThreshWatts') || 0 : 0;
  const top = Math.max(1, cap, ...s.map((p) => p[key])) * 1.1, x = (i) => L + ((W - L - 10) * i) / Math.max(1, s.length - 1), y = (q) => H - B - ((H - B - 10) * q) / top;
  const root = g('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `${t(PERIOD[period])}: ${Math.min(...s.map((p) => p[key]))} - ${Math.max(...s.map((p) => p[key]))} ${unit}` });
  for (let i = 0; i <= 4; i++) { const q = (top * i) / 4; root.append(g('line', { x1: L, x2: W - 10, y1: y(q), y2: y(q), class: 'c-grid' }), g('text', { x: L - 6, y: y(q) + 4, class: 'c-txt end' }, key === 'a' ? q.toFixed(1) : Math.round(q))); }
  const loc = document.documentElement.lang; const when = (p) => new Date(p.at).toLocaleString(loc, period ? { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' });
  const n = 3; for (let i = 0; i <= n; i++) { const k = Math.round(((s.length - 1) * i) / n); root.append(g('text', { x: x(k), y: H - 12, class: `c-txt ${i === 0 ? 'start' : i === n ? 'end' : 'mid'}` }, when(s[k]))); }
  root.append(g('path', { d: s.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[key]).toFixed(1)}`).join(''), class: 'c-line' }));
  if (cap) root.append(g('line', { x1: L, x2: W - 10, y1: y(cap), y2: y(cap), class: 'c-cap' }), g('text', { x: W - 12, y: y(cap) - 5, class: 'c-txt end' }, `${t('Power cap')}: ${cap} W`));
  return [h('p', { class: 'legend' }, key === 'w' ? 'W' : 'A'), root, h('details', {}, h('summary', {}, t('Show as a table')),
    view.table([t('Date/Time'), unit], s.map((p) => [new Date(p.at).toLocaleString(loc), key === 'a' ? p.a.toFixed(1) : String(p.w)]), null, { label: unit }))];
}

// --- diagnostics
const DIAG = { arp: ['diagArp'], ifconfig: ['diagIfconfig'], netstat: ['diagNetStat'], ping: ['diagPing', true], gettracelog: ['diagGetTraceLog'] };

const PEF = ['Event', 'Reboot', 'Power cycle', 'Power off', 'No action', 'Generate alert'];
const PARTS = ['Index', 'Label', 'Size', 'Read only', 'Attached', 'Delete', 'Type', 'Status', 'Progress', 'Created'];
const USERS = ['User', 'State', 'User name', 'iDRAC privilege', 'LAN privilege', 'Serial privilege', 'Serial over LAN'];
// The rows of the directory tests, as the original pages: [label, element, lookup switch]. A row with a switch and no value
// is not applicable when that DNS lookup is off, not run otherwise.
const AD = [['Keytab file exists', 'adSSOKeytabExists'], ['Keytab file is valid', 'adSSOKeytabValid'], ['Getting a ticket (TGT) from the server', 'adSSOGetTGT'],
  ['Ping directory server', 'adPingServer'], ['Directory server DNS name', 'adDirServerDNS'], ['DNS lookup of the directory servers', 'adDNSLookupDC', 'Dc'], ['DNS lookup of the global catalogs', 'adDNSLookupGC', 'Gc'],
  ...[1, 2, 3, 4].map((i) => [`Connect to directory server ${i} (unencrypted)`, `adConnDC${i}`, i === 4 && 'Dc']), ...[1, 2, 3, 4].map((i) => [`Connect to directory server ${i} (SSL)`, `adConnDC${i}SSL`, i === 4 && 'Dc']),
  ...[1, 2, 3, 4].map((i) => [`Connect to global catalog ${i} (unencrypted)`, `adConnGC${i}`, i === 4 && 'Gc']), ...[1, 2, 3, 4].map((i) => [`Connect to global catalog ${i} (SSL)`, `adConnGC${i}SSL`, i === 4 && 'Gc']),
  ['Certificate validation', 'adCertValidation'], ['User authentication', 'adUserAuthentication'], ['User authorization', 'adUserAuthorization'], ['iDRAC device object exists', 'adDRACDevObjExists']];
const LDAP = [['Ping directory server', 'adPingServer'], ['Directory server DNS name', 'adDirServerDNS'], ['LDAP connection to the directory server', 'adConnGC1SSL'], ['Certificate validation', 'adCertValidation'],
  ['User DN exists', 'adDRACDevObjExists'], ['User authentication', 'adUserAuthentication'], ['User authorization', 'adUserAuthorization']];
const RESULT = { Passed: 'Passed', Disabled: 'Disabled', 'Not Run': 'Not run', 'Not Configured': 'Not configured', 'Not Applicable': 'Not applicable', Failed: 'Failed' };
const LAN = [['4', 'Administrator'], ['3', 'Operator'], ['2', 'User'], ['15', 'None']];
const uc = (label, get, o) => ({ label, get, ctl: 'check', set: 'user', ...o });
// f: the field of forms.js useredit that each control is.
const USER = [['General', [{ label: 'User ID', get: 'id' }, uc('Enable user', 'enabled', { f: 'u.enabled' }), { label: 'User name', get: 'name', ctl: 'text', set: 'user', max: 16, f: 'u.name' }, uc('Change password', null, { f: 'u.chpw' }),
  { label: 'New password', ctl: 'password', set: 'user', max: 20, f: 'u.pw' }, { label: 'Confirm new password', ctl: 'password', set: 'user', max: 20, f: 'u.pw2' }]],
['IPMI user privileges', [{ label: 'Maximum LAN user privilege granted', get: 'lanPriv', ctl: 'select', options: LAN, set: 'user', f: 'u.lan' }, { label: 'Maximum serial port user privilege granted', get: 'serialPriv', ctl: 'select', options: LAN, set: 'user', f: 'u.serial' }, uc('Enable serial over LAN', 'solEnabled', { f: 'u.sol' })]],
['iDRAC user privileges', [{ label: 'Roles', get: 'privileges', ctl: 'select', options: [['511', 'Administrator'], ['499', 'Operator'], ['1', 'Read only'], ['0', 'None']], other: 'Custom', set: 'user', f: 'u.role' },
  ...['Log in to the iDRAC', 'Configure the iDRAC', 'Configure users', 'Clear logs', 'Execute server control commands', 'Access the virtual console', 'Access virtual media', 'Test alerts', 'Execute diagnostic commands'].map((l, b) => uc(l, 'privileges', { bit: b, f: `u.p${b}` }))]]];

// What the drawings below show, for the search: rows, or [label, data names].
export const LABELS = {
  health: KINDS.map(([, l]) => [l]), preview: [['Settings'], ['Launch']], redundancy: [['Redundancy status']], powerStatus: [['Power state', 'pwState']],
  hwInventory: HW.flatMap(([tag, l, cols]) => [[l, tag], ...cols.map(([c, n]) => [c, n, l])]), fwInventory: FW.map(([l, tags]) => [l, tags.join(' ')]),
  bootCapture: [['iDRAC time', 'systemTime'], ['Number of recordings', 'bootCapCount'], ['Recording', 'bootCapFname0'], ['Date/Time', 'bootCapDate0']],
  pef: PEF.map((l, i) => [l, ['PEFName', 'PEFAction', 'PEFAction', 'PEFAction', 'PEFAction', 'PEFAlert'][i]]),
  partitions: PARTS.map((l, i) => [l, ['vfkPartID', 'vfkPartLabel', 'vfkPartSize', 'vfkPartProt', 'vfkPartAttach', 'isKillable', 'vfkPartEmu', 'vfkPartStatus', 'vfkPartProgress', 'vfkPartDateCreate'][i]]),
  users: USERS.map((l, i) => [l, ['id', 'enabled', 'name', 'privileges', 'lanPriv', 'serialPriv', 'solEnabled'][i]]),
  userEdit: USER, adTest: AD.map(([l, n]) => [l, n]), ldapTest: LDAP.map(([l, n]) => [l, n]), adLog: [['Test log', 'adTestLog']], ldapLog: [['Test log', 'adTestLog']], amperage: [['Location'], ['Reading', 'ampReading1']],
  graphSettings: [['Graph period'], ...PERIOD.map((l) => [l, 'powergraphdata', 'Graph period'])], graphWatts: [], graphAmps: [], vfkNote: [],
  lcd: [['Text', 'lcdText'], ['Colour', 'lcdColor'], ['Blinking', 'lcdBlink']], fwupdate: [['Running firmware', 'fwVersion'], ['Standby firmware', 'rollBackfwVersion'], ['Upload'], ['Roll back to the standby firmware'], ['Preserve configuration']], diag: [['Command', `${Object.keys(DIAG).join(' ')} ${Object.values(DIAG).map(([n]) => n).join(' ')}`], ['Submit'], ['Clear']],
};

// --- the port of the console relay, beside Dell's console port (relayport.js)
const DELL_PORTS = ['webHTTPPort', 'webHTTPSPort', 'sshPort', 'telnetPort', 'kvmPort', 'remoteSyslogPort'];
const RELAY_ERR = { rights: 'Your user may not configure the iDRAC.', dell: 'Another service already uses this port.', busy: 'This port is in use on the iDRAC.',
  range: 'Enter a number from 1 to 65535.', write: 'The iDRAC could not save the setting.', closed: 'The console relay did not answer: it may be stopped, or this browser may not accept its certificate yet.' };
const relayWarn = (s) => (s && s.port !== s.configured ? t(`Port ${s.configured} is taken by another service: the console uses port ${s.port} until it is free.`) : '');
export const relayCheck = (q, a) => (!/^\d{1,5}$/.test(q) || +q < 1 || +q > 65535 ? 'Enter a number from 1 to 65535.'
  : DELL_PORTS.some((n) => portNum((a.get(n) ?? '').trim()) === +q) ? 'Another service already uses this port.' : null);
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

// --- the firmware update, as Dell's fwupdate.html does it: upload, check of the image, writing, or a switch to the standby one
const FW_FAIL = { 8: 'The update was stopped.', 9: 'The update failed.', 10: 'The image could not be verified.', 12: 'The iDRAC is not in recovery mode.', 13: 'This version cannot be installed over the running one.' };
const RESTART = 'The iDRAC restarts with the firmware that was written; this session ends. Log in again in about three minutes.';
let fwOwner = false;
const fwRelease = async (api) => { if (fwOwner) { fwOwner = false; try { await api.fwPost('/data/fwCancel'); } catch { /* the iDRAC restarts */ } } };
const fwLeave = (api) => { const go = () => { if (!location.hash.startsWith('#/fwupdate')) { fwRelease(api); removeEventListener('hashchange', go); } }; addEventListener('hashchange', go); addEventListener('pagehide', () => fwRelease(api), { once: true }); };
const kb = (n) => `${(n / 1048576).toFixed(1)} MB`;

function fwPage(view) {
  const api = view.ctx.api, me = Symbol('fw'); fwPage.turn = me;
  const live = () => fwPage.turn === me && location.hash.startsWith('#/fwupdate');
  const say = h('p', { class: 'fwsay', role: 'status', 'aria-live': 'polite' }), cur = h('dd', {}, '…'), standby = h('dd', {}, '…');
  const tell = (x, bad = false) => { say.textContent = x ? t(x) : ''; say.classList.toggle('bad', bad); };
  const file = h('input', { type: 'file', id: 'fw-file', accept: '.d6,application/octet-stream' });
  const keep = h('input', { type: 'checkbox', id: 'fw-keep', checked: true });
  const step = h('div', { class: 'fwstep' });
  const btn = (label, onclick, main = false) => h('button', { type: 'button', class: main ? 'btn main' : 'btn plain', onclick }, t(label));
  const can = view.ctx.can(2);
  const fail = (e) => { if (!live()) return; fwRelease(api); tell(e?.code === 'server' && e.detail === 'short' ? 'The iDRAC received only part of the file: nothing was written.' : e?.code === 'server' ? 'The iDRAC refused the file.' : e?.code === 'network' ? 'The iDRAC did not answer.' : 'The iDRAC refused the request.', true); first(); };
  const read = async () => { try { const a = await api.get(['fwVersion', 'rollBackfwVersion']); cur.textContent = a.get('fwVersion') || '?'; const r = a.get('rollBackfwVersion'); standby.textContent = !r || r === 'Not Available' ? t('none') : r; return a; } catch { return null; } };

  // Step 1: a file to send, or the standby firmware
  const first = () => {
    if (!can) { step.replaceChildren(h('p', {}, t('Your user may not configure the iDRAC.'))); return; }
    step.replaceChildren(h('div', { class: 'fwrow' }, h('label', { for: 'fw-file' }, t('Firmware image (firmimg.d6)')), file, btn('Upload', upload, true)),
      h('div', { class: 'fwrow' }, btn('Roll back to the standby firmware', rollback)));
  };
  // Step 2: the iDRAC checked the image; its version against the running one
  const second = (label, now, next, go) => step.replaceChildren(
    h('dl', { class: 'about' }, h('dt', {}, t('Current version')), h('dd', {}, now || '?'), h('dt', {}, t(label)), h('dd', {}, next || '?')),
    h('div', { class: 'fwrow' }, keep, h('label', { for: 'fw-keep' }, t('Preserve configuration'))),
    h('div', { class: 'fwrow' }, btn(label === 'New version' ? 'Update' : 'Roll back', go, true), btn('Cancel', () => { fwRelease(api); tell(''); first(); })));

  async function upload() {
    const f = file.files?.[0]; if (!f) return tell('Choose a file.', true);
    if (!/\.d6$/i.test(f.name) || f.size < 1048576 || f.size > 64 << 20) return tell('Choose the firmware image, a .d6 file of about 56 MB.', true);
    step.replaceChildren(); const t0 = Date.now(); let tick = 0;
    const show = () => { say.textContent = `${t('Uploading')} ${kb(f.size)}… ${Math.round((Date.now() - t0) / 1000)} s`; };
    try {
      await api.get(['fwVersion', 'fwSemStatus', 'fwUpdateState']); fwOwner = true; fwLeave(api);
      show(); tick = setInterval(show, 1000);
      await api.fwUpload(f); clearInterval(tick);
      await api.set('fwUpdateState:2', { answers: ['fwUpdateState'] });
      const a = await api.get(['fwVersion', 'spfwInfo']);
      if (!live()) return;
      if (a.get('spfwInfo') !== '1') { fwRelease(api); tell('This file is not an iDRAC6 firmware image: nothing was written.', true); return first(); }
      tell(`${t('Upload complete.')} ${Math.round((Date.now() - t0) / 1000)} s`);
      second('New version', a.get('fwVersion'), a.get('spfwVer'), write);
    } catch (e) { clearInterval(tick); fail(e); }
  }
  async function write() {
    if (!confirm(t('The firmware is written now; the iDRAC then restarts. Do not cut its power until it answers again. Go on?'))) return;
    const ans = { answers: ['fwUpdate', 'fwUpdateState', 'firmwareIntStatus', 'fwProgress'] };
    step.replaceChildren(); say.textContent = `${t('Writing the firmware…')} 0 %`; say.classList.remove('bad');
    try { await api.set(`fwUpdate:${keep.checked ? 1 : 0}`, ans); await api.set('fwUpdateState:4', ans); } catch (e) { return fail(e); }
    progress();
  }
  // Every 2 s, as Dell's page; an iDRAC that stops answering is restarting.
  async function progress() {
    let misses = 0;
    while (live()) {
      await pause(2000);
      let a; try { a = await api.get(['fwProgress', 'fwUpdate', 'firmwareIntStatus']); misses = 0; } catch (e) { if (e.code === 'expired' || ++misses >= 3) return done(); continue; }
      const st = parseInt(a.get('firmwareIntStatus'), 10), pc = parseInt(a.get('fwProgress'), 10);
      if (FW_FAIL[st]) { fwRelease(api); tell(FW_FAIL[st], true); return first(); }
      if (st === 7 || st === 11 || pc >= 100) { await fwRelease(api); return done(); }
      if (!Number.isNaN(pc)) say.textContent = `${t('Writing the firmware…')} ${pc} %`;
    }
  }
  function done() { fwOwner = false; tell(RESTART); step.replaceChildren(h('p', {}, h('a', { href: location.pathname }, t('Log in again')))); api.forget(); }

  async function rollback() {
    step.replaceChildren(); tell('Reading the standby firmware…');
    try {
      await api.fwPost('/fwupload/fwupload.esp'); await api.get(['fwVersion', 'fwSemStatus']); fwOwner = true; fwLeave(api);
      const a = await read(); if (!live()) return;
      const r = a?.get('rollBackfwVersion');
      if (!r || r === 'Not Available') { fwRelease(api); tell('There is no standby firmware to go back to.', true); return first(); }
      setTimeout(() => { if (fwOwner) api.set('fwUpdateState:3', { answers: ['fwUpdateState'] }).catch(() => {}); }, 2000);
      tell(''); second('Standby version', a.get('fwVersion'), r, switchTo);
    } catch (e) { fail(e); }
  }
  async function switchTo() {
    if (!confirm(t('The iDRAC switches to the standby firmware and restarts. Go on?'))) return;
    step.replaceChildren(); tell('Switching…');
    try {
      const a = await api.set(`fwRollback:${keep.checked ? 1 : 0},fwUpdateState:4`, { answers: ['firmwareRollBackStatus', 'fwUpdateState'] });
      if (a.get('firmwareRollBackStatus') !== null && a.get('firmwareRollBackStatus') !== '1') { fwRelease(api); tell('The rollback failed.', true); return first(); }
      done();
    } catch (e) { fail(e); }
  }

  // An update already being written (another session, or this page reloaded): its progress; a lock left by a page that was
  // closed is cleared, as Dell's page does.
  (async () => {
    await read();
    let a; try { a = await api.get(['fwVersion', 'fwSemStatus', 'fwUpdateState']); } catch { a = null; }
    if (!live()) return;
    const st = parseInt(a?.get('fwUpdateState') ?? '0', 10);
    if (st === 4 || st === 6) { tell('An update is being written…'); return progress(); }
    if (st > 0 && can) { try { await api.set('fwUpdateState:0', { answers: ['fwUpdateState'] }); } catch { /* shown by the next request */ } }
    first();
  })();
  return [h('dl', { class: 'about' }, h('dt', {}, t('Running firmware')), cur, h('dt', {}, t('Standby firmware')), standby),
    h('p', { class: 'note' }, t('The iDRAC keeps two firmwares: an update is written over the standby one, which then starts; the running one becomes the standby.')),
    step, say,
    h('p', { class: 'note' }, t('Dell’s own update page is still there:'), ' ', h('a', { href: '/login.html' }, '/login.html'), ', Remote Access, iDRAC6, Update.')];
}

export const CUSTOM = {
  fwupdate: fwPage,
  // A row: the port in use; with o.edit, the setting, saved by its own button.
  relayPort(view, o) {
    const id = view.uid('f'), label = t(o.label), edit = !!o.edit && !!view.form && view.ctx.can(2);
    const shown = h('span', { class: 'relaynow' }, ring()), msg = h('span', { class: 'relaymsg', role: 'status' });
    const input = o.edit ? h('input', { id, type: 'text', inputmode: 'numeric', maxlength: 5, autocomplete: 'off', spellcheck: 'false', disabled: true }) : null;
    const save = edit ? h('button', { class: 'btn', type: 'button', disabled: true }, t('Save')) : null;
    let state = null;
    const say = (text, bad, link) => msg.replaceChildren(...(text ? [h('br'), h(bad ? 'strong' : 'span', {}, text)] : []),
      ...(link && state && location.protocol === 'https:' ? [' ', h('a', { href: `https://${location.hostname}:${state.port}/`, target: '_blank', rel: 'noopener' }, t('Accept the certificate of the relay'))] : []));
    const paint = (s) => {
      state = s;
      if (input) { input.value = s ? String(s.configured) : ''; input.disabled = !edit || !s; }
      if (save) save.disabled = !s;
      shown.replaceChildren(input ? '' : s ? String(s.port) : t('N/A'));
      say(s ? relayWarn(s) : t('The console relay is not running.'), !s || s.port !== s.configured);
    };
    void relayState().then(paint);
    if (save) save.addEventListener('click', async () => {
      const q = input.value.trim(), bad = relayCheck(q, view.a);
      if (bad) { say(t(bad), true); input.focus(); return; }
      const cur = await relayState();
      if (!cur) { paint(null); return; }
      input.disabled = save.disabled = true; msg.replaceChildren(' ', ring());
      const r = await setRelayPort(cur.port, +q);
      if (r.error) { input.disabled = save.disabled = false; say(t(RELAY_ERR[r.error] || RELAY_ERR.closed), true, r.error === 'closed'); return; }
      let s = null;
      for (let i = 0; i < 20; i++) { await pause(500); s = await relayState(); if (s && s.configured === r.port) break; }
      paint(s);
      if (s && s.port === r.port) say(t(`Saved: the console uses port ${r.port}.`));
    });
    return h('tr', {}, h('th', { scope: 'row' }, input ? h('label', { for: id }, label) : label, o.hint && h('small', {}, ` (${t(o.hint)})`)),
      h('td', {}, shown, input, save && ' ', save, msg));
  },
  options(kind, a) {
    if (!kind) return [];
    if (kind === 'partitions') return parts(a).filter((p) => p.get('vfkPartAttach') === '1').map((p) => [String(+p.get('vfkPartID') + 16), `vFlash ${p.get('vfkPartID')}: ${p.get('vfkPartLabel') || ''}`]);
    if (kind === 'countries') {
      let names; try { names = new Intl.DisplayNames([document.documentElement.lang], { type: 'region' }); } catch { /* codes only */ }
      return COUNTRIES.map((k) => [k, names ? `${names.of(k)} (${k})` : k]);
    }
    const used = parts(a);
    if (kind === 'freeIndex') { const ids = used.map((p) => p.get('vfkPartID')); return Array.from({ length: 16 }, (_, i) => String(i + 1)).filter((i) => !ids.includes(i)).map((i) => [i, i]); }
    return used.filter((p) => p.get('vfkPartAttach') !== '1').map((p) => [p.get('vfkPartID'), `${p.get('vfkPartID')}: ${p.get('vfkPartLabel') || ''}`]);
  },
  health(view) {
    return view.table([t('Status'), t('Component')], KINDS.map(([id, label, to, red]) => [statusIcon(worst(view.a, id, red)), pageLink(to, t(label))]), null, { label: t('Server health') });
  },
  preview(view) {
    const img = h('img', { alt: t('Virtual console preview'), class: 'shot', hidden: true }), msg = h('p', { class: 'noshot' }, t('No preview'));
    const off = view.a.get('kvmEnabled') === '0' || !view.ctx.can(32);
    // Dell's own "no signal" picture (images/nosignal.png, 700x525) has white margins: our text in its place
    img.addEventListener('load', () => { const none = img.naturalWidth === 700 && img.naturalHeight === 525; img.hidden = none; msg.hidden = !none; msg.textContent = t(none ? 'No signal' : 'No preview'); msg.classList.toggle('nosignal', none); });
    img.addEventListener('error', () => { img.hidden = true; msg.hidden = false; msg.textContent = t('No preview'); msg.classList.remove('nosignal'); });
    const load = async (manual) => { const u = await view.ctx.preview(manual); const i = document.querySelector('img.shot'); if (u && i) i.src = u; };
    // every visit refreshes it, as the Refresh link does; a server that is off gets a manual capture (Dell's
    // page skips its automatic one then, and its picture stays empty)
    if (!off && !view.auto) view.after = () => load(view.a.get('pwState') !== '1');
    return [h('div', { class: 'shotbox' }, img, msg), h('ul', { class: 'links row' }, h('li', {}, pageLink('vkvmconfig', t('Settings'))),
      !off && h('li', {}, h('a', { href: '#/console' }, t('Launch'))),
      !off && h('li', {}, h('button', { class: 'lnk', type: 'button', onclick: () => load(true) }, t('Refresh'))))];
  },
  redundancy(view) {
    const r = ['256', '257', '258'].map((i) => typeOf(view.a, i)).find(Boolean);
    const v = r?.get('reading');
    return view.table([t('Status'), t('Redundancy status')], [[statusIcon(r?.get('sensorStatus') || (/^full$/i.test(v || '') ? 'Normal' : /^lost$/i.test(v || '') ? 'Critical' : /^degraded$/i.test(v || '') ? 'Warning' : '')), F.redundancy(v)]], null, { label: t('Redundancy status') });
  },
  powerStatus(view) { return h('p', { class: 'big' }, `${t('Power state')}: `, h('strong', {}, F.power(view.a.get('pwState')))); },
  hwInventory(view) {
    const out = [];
    for (const [tag, title, cols] of HW) {
      const items = view.a.list('HWINVs', tag); if (!items.length) continue;
      out.push(h('h3', {}, t(title)), view.table([t('Component'), ...cols.map(([l]) => t(l))], items.map((e) => [e.get('InstanceID') || t('N/A'), ...cols.map(([, n]) => e.get(n) || t('N/A'))]), null, { rowHead: true, label: t(title) }));
    }
    return inventory(view, out, false);
  },
  fwInventory(view) {
    const a = view.a;
    const lines = FW.map(([l, tags]) => [t(l), tags.map((n) => a.list('SWINVs', n)[0]?.get(n) ?? a.list('SWINVs', n)[0]?.root.textContent.trim()).find(Boolean)]).filter(([, x]) => x);
    return inventory(view, view.table([t('Component'), t('Firmware version')], lines, null, { rowHead: true, label: t('Firmware inventory') }), true);
  },
  bootCapture(view) {
    const n = +view.a.get('bootCapCount') || 0;
    const files = [0, 1, 2].map((i) => [view.a.get(`bootCapFname${i}`), view.a.get(`bootCapDate${i}`), view.a.get(`bootSortDate${i}`)]).filter(([f]) => f && !/No Recording/i.test(f));
    return [view.rows([{ label: 'iDRAC time', get: 'systemTime' }, { label: 'Number of recordings', text: String(n) }]),
      view.table([t('Recording'), t('Date/Time')], files.map(([f, d]) => [f, d || '']), 'No recording.', { rowHead: true, label: t('Boot cycles') })];
  },
  pef(view) {
    const f = view.form, free = !!f?.open('setAllPEFalerts');
    const at = (key) => (f?.key(key) ? { 'data-f': key } : {});
    const tip = free ? {} : { title: why('setPEF') };
    const list = view.a.list('pefdata', 'pefElement');
    const every = free && h('input', { type: 'checkbox', id: 'pef-all', checked: list.every((e) => e.get('PEFAlert') === '1'), onchange: () => {
      for (const e of document.querySelectorAll('#content [data-f^="alert."]')) if (e.checked !== every.checked) e.click();
    } });
    return [free && h('p', {}, h('label', {}, every, ' ', t('Generate an alert for every event'))), view.table(PEF.map((x) => t(x)), list.map((e) => {
      const n = (e.get('PEFNumber') || '').trim(), act = +e.get('PEFAction') || 0; const bit = [2, 3, 1].map((b) => !!((act >> b) & 1));
      // The original page offers no action for the removable flash media.
      const flash = /^Removable Flash Media/.test(e.get('PEFName') || '');
      const radio = (label, on, value) => h('input', { type: 'radio', name: `pef${n}`, value, disabled: true, checked: on, ...tip, 'data-set': 'setPEF', ...at(`act.${n}`), 'data-never': flash && value !== '0' ? true : undefined, 'aria-label': `${e.get('PEFName')}: ${t(label)}` });
      return [e.get('PEFName') || '', radio('Reboot', bit[0], '4'), radio('Power cycle', bit[1], '8'), radio('Power off', bit[2], '2'), radio('No action', !bit.some(Boolean), '0'),
        h('input', { type: 'checkbox', disabled: true, checked: e.get('PEFAlert') === '1', ...tip, 'data-set': 'setPEF', ...at(`alert.${n}`), 'aria-label': `${e.get('PEFName')}: ${t('Generate alert')}` })];
    }), null, { rowHead: true, label: t('Platform event filters list') })];
  },
  vfkNote(view) {
    const a = view.a, m = [];
    const card = a.get('vfkSDCardPresent');
    if (a.get('amea_sd_present') === '0') m.push('The slot of the SD card is not available.');
    else if (card === '0') m.push('There is no SD card.');
    if (card !== '0' && a.get('vfkLicense') === '0') m.push('The card is not a vFlash card: features are limited.');
    if (card !== '0' && a.get('vfkWriteProtected') === '1') m.push('The card is write protected.');
    if (a.get('vfkCardInitStatus') === '0' && card === '1') m.push('The card is not initialised.');
    if (a.get('vfkSDEnable') === '0') m.push('vFlash is disabled.');
    if (+a.get('vmActSes') > 0) m.push('Virtual media is in use.');
    return m.length ? h('ul', { class: 'notes' }, m.map((x) => h('li', {}, t(x)))) : null;
  },
  // With the form of the page (forms.js vflashmanage): the two boxes of each partition, and Delete where the original page has it.
  partitions(view) {
    const f = view.form, key = (k) => (f?.key(k) ? k : undefined), busy = (p) => /^[1-6]$/.test(p.get('vfkPartStatus') || '');
    const del = (p) => (f?.def.actions?.delete && !busy(p) && view.a.get('vfkWriteProtected') !== '1' && p.get('isKillable') === '1'
      ? f.actButton('delete', t('Delete'), () => view.ctx.act('delete', p.get('vfkPartID')), p.get('vfkPartID')) : t('N/A'));
    return view.table(PARTS.map((x) => t(x)), parts(view.a).map((p) => [p.get('vfkPartID'), p.get('vfkPartLabel') || '', F.mb(p.get('vfkPartSize')),
      h('input', { type: 'checkbox', disabled: true, checked: p.get('vfkPartProt') === '1', title: key(`ro.${p.get('vfkPartID')}`) ? undefined : why(['vfkPartReadOnly', 'vfkPartReadWrite']), 'data-set': 'vfkPartReadOnly vfkPartReadWrite', 'data-f': key(`ro.${p.get('vfkPartID')}`), 'aria-label': `${p.get('vfkPartID')}: ${t('Read only')}` }),
      h('input', { type: 'checkbox', disabled: true, checked: p.get('vfkPartAttach') === '1', title: key(`at.${p.get('vfkPartID')}`) ? undefined : why(['vfkPartAttach', 'vfkPartDetach']), 'data-set': 'vfkPartAttach vfkPartDetach', 'data-f': key(`at.${p.get('vfkPartID')}`), 'aria-label': `${p.get('vfkPartID')}: ${t('Attached')}` }), del(p),
      F.emu(p.get('vfkPartEmu')), F.part(p.get('vfkPartStsCompletionCode') === '1' || p.get('vfkPartStatus') === '0' ? '0' : p.get('vfkPartStatus')), p.get('vfkPartProgress') || '', p.get('vfkPartDateCreate') || p.get('vfkPartDateCreated') || '']), 'There is no partition.', { label: t('Partitions') });
  },
  users(view) {
    return view.table(USERS.map((x) => t(x)), view.a.list(null, 'user').map((u) => {
      const id = u.get('id');
      return [id === '1' || !view.ctx.can(4) ? id : pageLink('usermenu', id, id), F.enabled(u.get('enabled')), u.get('name') || '', F.role(u.get('privileges')), F.ipmi(u.get('lanPriv')), F.ipmi(u.get('serialPriv')), F.enabled(u.get('solEnabled'))];
    }), null, { label: t('Users') });
  },
  userEdit(view) {
    const u = view.a.list(null, 'user').find((e) => e.get('id') === view.param);
    if (!u) return h('p', { role: 'status' }, t('The iDRAC did not send this user.'));
    const sub = new View(view.ctx, u, 'u', [], view.form);
    return USER.flatMap(([title, r]) => [h('div', { class: 'sh' }, h('h2', {}, t(title))), sub.rows(r)]);
  },
  // The results of the last test of this page (forms.js diagOf), shown once a test was run, as on the original page.
  tests(view, rows, id) {
    const a = diagOf.get(id); if (!a) return h('p', {}, t('Enter a user of the directory, then start the test.'));
    const val = (n, sw) => { const x = a.get(n); if ((x === null || x === '') && sw) return t(a.get(`${sw}SRVLookupEnable`) === '0' ? 'Not applicable' : 'Not run'); return RESULT[x] ? t(RESULT[x]) : x ?? ''; };
    return view.table([t('Test'), t('Result')], rows.map(([l, n, sw]) => [t(l), val(n, sw)]), null, { rowHead: true, label: t('Test results') });
  },
  adTest: (view) => CUSTOM.tests(view, AD, 'adtest'),
  ldapTest: (view) => CUSTOM.tests(view, LDAP, 'ldaptest'),
  adLog: (view) => CUSTOM.diagLog(view, 'adtest'),
  ldapLog: (view) => CUSTOM.diagLog(view, 'ldaptest'),
  // The log of the last test; the LDAP page turns \2a \28 \29 back into * ( ).
  diagLog(view, id) {
    const a = diagOf.get(id); if (!a) return null;
    const log = (a.get('adTestLog') || '').replace(id === 'ldaptest' ? /\\(2a|28|29)/g : /$^/, (m, x) => ({ '2a': '*', 28: '(', 29: ')' })[x]);
    return h('pre', { class: 'testlog', tabindex: 0 }, log);
  },
  amperage(view) {
    const names = (typeOf(view.a, '2')?.list(null, 'sensor') || []).map((s) => [s.get('name') || '', s.get('reading') || '']);
    const lines = [1, 2, 3, 4].map((i) => { const v = view.a.get(`ampReading${i}`); if (!v || v === 'powerOff' || +v === 0) return null;
      const volt = names.find(([n]) => new RegExp(`PS ?${i}\\b`, 'i').test(n)); return [`PS ${i}`, `${v} A${volt ? ` | ${volt[1]}` : ''}`]; }).filter(Boolean);
    return view.table([t('Location'), t('Reading')], lines, 'No reading: the server may be off.', { rowHead: true, label: t('Amperage') });
  },
  graphSettings(view) {
    const sel = h('select', { id: 'period', onchange: (e) => { period = +e.target.value; view.ctx.reload([`powergraphdata(${period})`]); } }, PERIOD.map((l, i) => h('option', { value: i, selected: i === period }, t(l))));
    return h('p', {}, h('label', { for: 'period' }, `${t('Graph period')}: `), sel);
  },
  graphWatts: (view) => graph(view, 'w', 'W'),
  graphAmps: (view) => graph(view, 'a', 'A'),
  lcd(view) {
    const c = view.a.get('lcdColor');
    return [h('div', { class: `lcd c${c === '1' || c === '2' ? c : 0}${view.a.get('lcdBlink') === '1' ? ' blink' : ''}`, role: 'img', 'aria-label': `${t('LCD')}: ${view.a.get('lcdText') || ''}` }, view.a.get('lcdText') || ''),
      view.rows([{ label: 'Text', get: 'lcdText' }, { label: 'Colour', text: c === '1' ? 'Blue' : c === '2' ? 'Amber' : 'Off' }, { label: 'Blinking', get: 'lcdBlink', fmt: 'yesno' }])];
  },
  diag(view) {
    // Found again when it is needed: a change of language moves the old output to the new page.
    const pre = h('pre', { tabindex: 0, 'data-keep': 'diag' }); const out = { set textContent(x) { (document.querySelector('[data-keep=diag]') || pre).textContent = x; } };
    const inp = h('input', { id: 'cmd', type: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: 80 });
    const run = async (e) => {
      e.preventDefault(); const w = inp.value.trim().replace(/^racadm\s+/, '').split(/\s+/); const d = DIAG[w[0]?.toLowerCase()];
      if (!w[0] || (!d && w[0] !== 'help') || (d?.[1] && !/^[\w.:]{1,64}$/.test(w[1] || ''))) { out.textContent = w[0] ? t('Unknown command, or missing argument.') : ''; return; }
      if (!d) { out.textContent = `${Object.keys(DIAG).join('\n')}`; return; }
      out.textContent = t('Please wait...');
      const a = await view.ctx.read([d[1] ? `${d[0]}(${w[1]})` : d[0]]);
      out.textContent = a ? a.get('diagnosticCmd') ?? a.get(d[0]) ?? t('No answer') : '';
    };
    return [h('p', {}, `${t('Commands:')} arp, ifconfig, netstat, ping <${t('address')}>, gettracelog`), h('form', { class: 'cmd', onsubmit: run }, h('label', { for: 'cmd' }, t('Command')), inp, h('button', { class: 'btn main', type: 'submit' }, t('Submit')), h('button', { class: 'btn plain', type: 'button', onclick: () => { out.textContent = ''; } }, t('Clear'))), h('div', { role: 'log', 'aria-label': t('Result') }, pre)];
  },
};
