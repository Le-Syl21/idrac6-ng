import { Api } from './api.js';
import { PAGES, TREE, getsOf, setsOf } from './pages.js';
import { View, h, note, why, ring } from './render.js';
import { t, lang, langs } from './i18n.js';
import { NAMES, tag } from './langs.js';
import { langBar, keepState } from './langbar.js';
import { Help } from './help.js';
import { Answer } from './xml.js';
import { Search, locate } from './search.js';
import { Form, ask, hasForm } from './formview.js';
import { baseOf, build, differences, fieldsOf } from './forms.js';
import { RELAY_DEFAULT, relayState, relayUrl } from './relayport.js';
import { demoSocket } from './console-server.js';

const api = new Api();
const app = document.getElementById('app');
const NOTHING = new Answer(new DOMParser().parseFromString('<root/>', 'text/xml').documentElement);
// The form of the page, the page that is being saved, what came of the last Apply.
let form = null, saving = null, outcome = null, stale = false;
let box = { amea: null, sys: '', rights: null }, message = null, timer = 0, turn = 0, busy = 0;
const keep = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, x) => { try { localStorage.setItem(k, x); } catch { /* none */ } } };

// ---------------------------------------------------------------- places
const places = new Map();
for (const node of TREE) node.tabs.forEach((tab, i) => tab.pages.forEach(([id], j) => places.set(id, { node, i, j })));
const placeOf = (id) => { let p = id; while (p && !places.has(p)) p = PAGES[p]?.parent; return places.get(p); };
const can = (bit) => box.rights === null || (box.rights & bit) !== 0;
const tabsOf = (node) => node.tabs.filter((x) => !x.enterprise || box.amea !== '0').map((x) => ({ ...x, pages: x.pages.filter(([id]) => !PAGES[id].right || can(PAGES[id].right)) })).filter((x) => x.pages.length);
const home = 'sysSummary', mark = h('img', { src: 'icon.svg', alt: '', width: 32, height: 32 });
const help = new Help({ langs, t, closed: () => {} });
// Another language: the page is drawn again from the answer that is there, nothing is asked.
const bar = () => langBar({ langs, names: NAMES, tag, t, choose: (c) => { langs.choose(c); relang(); } });
function relang() { keepState(document.body, () => { if (api.loggedIn) draw(true); else showLogin(); }); void help.relang(); }
function route() {
  const [, id = '', param = ''] = location.hash.split('/');
  return { id: PAGES[id.replace(/\?.*/, '')] ? id.replace(/\?.*/, '') : id === 'about' || id === 'support' ? id : home, param: /^\d{1,2}$/.test(param) ? param : '' };
}

// ---------------------------------------------------------------- errors
const ERR = { expired: 'The session has expired. Log in again.', timeout: 'The iDRAC did not answer in time. Nothing more is sent.',
  shifted: 'The answer is not the one that was asked for: the server of the iDRAC is out of step. Nothing more is sent. Wait, then reload this page; if it goes on, the web server of the iDRAC has to be restarted.',
  badanswer: 'The answer of the iDRAC cannot be read.', network: 'The iDRAC cannot be reached.', http: 'The iDRAC answered with an error:', server: 'The iDRAC refused the request:',
  stopped: 'Requests are stopped. Reload this page.', readonly: 'This server only lets readings through: nothing was sent to the iDRAC.', refused: 'This page refused to send the request.' };
const LOGIN = { 1: 'Wrong user name or password.', 2: 'The user name is missing.', 3: 'The password is missing.', 4: 'This user may not log in.', 5: 'All the sessions are in use. Try again later.', 99: 'Login failed.' };
const errText = (e) => {
  if (e.code === 'login') return LOGIN[e.detail] ? t(LOGIN[e.detail]) : `${t(LOGIN[99])} ${e.detail}`;
  if (!e.code) console.error(e);
  return `${t(ERR[e.code] || 'Unexpected error:')}${e.code === 'http' || e.code === 'server' ? ` ${e.detail}` : e.code ? '' : ` ${e.message}`}`;
};
// Messages are functions: another language says them again.
let said = null;
function banner(say, kind = 'error') {
  said = say; const b = document.getElementById('banner'); if (!b) return;
  b.className = say ? `banner ${kind}` : 'banner'; b.textContent = say ? say() : '';
}

// One quiet status: said once, when a page or a command makes the reader wait, never for automatic refreshes.
let slow = [];
const status = (text) => { const e = document.querySelector('#busy span'); if (e && e.textContent !== text) e.textContent = text; };
api.onBusy = (on, auto) => {
  busy += on ? 1 : -1; slow.forEach(clearTimeout); slow = [];
  document.documentElement.toggleAttribute('data-busy', busy > 0);
  document.documentElement.toggleAttribute('data-wait', busy > 0 && !auto);
  if (!busy) status('');
  else if (!auto) slow = [['Reading from the iDRAC...', 1000], ['Still reading: some answers take minutes. The next request waits for this one.', 10000]].map(([x, d]) => setTimeout(() => status(t(x)), d));
};
api.onExpired = () => { message = () => t(ERR.expired); showLogin(); };
api.onStopped = (why_) => { clearTimeout(timer); banner(() => t(ERR[why_] || ERR.stopped)); };

const ctx = {
  can, busy: () => busy > 0, api,
  href: (id) => { const { param } = route(); return `#/${id}${PAGES[id]?.param && param ? `/${param}` : ''}`; },
  read: async (names) => { banner(null); try { return await api.get(names); } catch (e) { if (e.code !== 'expired') banner(() => errText(e)); return null; } },
  preview: async (manual) => { try { return await api.preview(manual); } catch (e) { if (manual && e.code !== 'expired') banner(() => errText(e)); return null; } },
  reload: (names) => load(false, names), again: () => { collect = null; load(false); }, act: (name, arg) => void act(name, arg),
};

// ---------------------------------------------------------------- login
function prefs() {
  // One button: light, then dark, then the system's choice. It says what is shown and what a click does.
  const th = h('button', { type: 'button', class: 'themebtn', onclick: (e) => { const x = { light: 'dark', dark: 'auto', auto: 'light' }[document.documentElement.dataset.theme || 'auto']; theme(x); keep.set('theme', x); themeButton(e.currentTarget); } });
  themeButton(th);
  return h('span', { class: 'prefs' }, bar(), th, help.available && h('button', { type: 'button', class: 'lnk helpbtn', onclick: () => void (help.isOpen ? help.close() : help.open(api.loggedIn ? route().id : 'login', step)) }, t('Help')));
}
const THEME_SAY = { light: 'Theme: light. Click to switch to dark.', dark: 'Theme: dark. Click to follow the system.', auto: 'Theme: follows the system. Click to switch to light.' };
function themeButton(b) { const cur = document.documentElement.dataset.theme || 'auto', say = t(THEME_SAY[cur]); b.dataset.themeNow = cur; b.title = say; b.setAttribute('aria-label', say); b.replaceChildren(themeIcon(cur)); }
// Sun, moon, and a circle half filled for the system's choice; drawn in the colour of the text.
function themeIcon(x) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 18, height: 18, 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' })) svg.setAttribute(k, v);
  const d = { light: ['M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10z', 'M12 1v3M12 20v3M1 12h3M20 12h3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1'],
    dark: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'], auto: ['M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z', '+M12 3a9 9 0 0 1 0 18z'] }[x];
  for (const p of d) { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', p.replace('+', '')); if (p[0] === '+') e.setAttribute('fill', 'currentColor'); svg.append(e); }
  return svg;
}
function theme(x) { if (x === 'light' || x === 'dark') document.documentElement.dataset.theme = x; else delete document.documentElement.dataset.theme; }

// Tab title as Dell writes it: the iDRAC's DNS name (cfgDNSRacName), "iDRAC6", the page; with several iDRACs open, each tab
// says which one it is. Before login the name is the one seen last on this iDRAC, else the address in the location bar.
let racName = (() => { try { return localStorage.getItem('racName') || ''; } catch { return ''; } })();
function title(page) { document.title = `${racName || location.hostname.replace(/[[\]]/g, '')} - iDRAC6 - ${page}`; }

function showLogin() {
  closeConsole(); clearTimeout(timer); turn++; form = saving = outcome = null; box = { amea: null, sys: '', rights: null }; landing = null; document.documentElement.lang = tag(lang());
  title(t('Login'));
  const user = h('input', { id: 'user', type: 'text', autocomplete: 'username', maxlength: 512, required: true, autocapitalize: 'none', spellcheck: 'false' });
  const pass = h('input', { id: 'password', type: 'password', autocomplete: 'current-password', maxlength: 254 });
  let dom = h('input', { id: 'domain', type: 'text', autocomplete: 'off', maxlength: 254, spellcheck: 'false', placeholder: t('This iDRAC') });
  // Dell's list when its login page can be read: this iDRAC, then the user domains of Active Directory.
  api.loginDomains().then((list) => {
    if (!list || !dom.isConnected || dom.value) return;
    const sel = h('select', { id: 'domain' }, h('option', { value: '' }, t('This iDRAC')), ...list.map((d) => h('option', { value: d }, d)));
    dom.replaceWith(sel); dom = sel;
  });
  const msg = h('p', { role: 'alert', class: 'msg' }); const tell = (f) => { message = f; msg.textContent = f ? f() : ''; }; tell(message);
  const ok = h('button', { type: 'submit', class: 'btn main' }, t('Submit'));
  const card = h('form', { class: 'login', onsubmit: async (e) => {
    e.preventDefault(); tell(null);
    const name = user.value.trim(), d = dom.value.trim();
    if (!name) { tell(() => t(LOGIN[2])); user.focus(); return; }
    if (!/^[\x20-\x7e\xa7]*$/.test(name + pass.value + d)) { tell(() => t('Only ASCII characters can be used here.')); return; }
    ok.disabled = true; ok.prepend(ring(), ' '); card.setAttribute('aria-busy', 'true');
    try { const p = pass.value; pass.value = ''; await api.login(d ? `${name}@${d}` : name, p); await start(); }
    catch (x) { tell(() => errText(x)); ok.disabled = false; ok.replaceChildren(t('Submit')); card.removeAttribute('aria-busy'); pass.focus(); }
  } }, h('h1', {}, t('Remote Access Controller')), msg,
  h('label', { for: 'user' }, t('User name')), user, h('label', { for: 'password' }, t('Password')), pass, h('label', { for: 'domain' }, t('Domain (Active Directory)')), dom,
  h('div', { class: 'buttons' }, h('button', { type: 'button', class: 'btn grey', onclick: () => { card.reset(); tell(null); user.focus(); } }, t('Cancel')), ok));
  app.replaceChildren(h('main', { class: 'loginpage' }, card, prefs(), h('a', { class: 'classic', href: '/login.html' }, t('Original interface'))));
  user.focus();
}

async function start() {
  message = null;
  if (ssoName) { ssoName = false; try { await api.userName(); } catch (e) { if (e.code === 'expired') return; } }
  try { const a = await api.get(['fwVersion', 'ameaPresent', 'hostname', 'sysDesc']); box.amea = a.get('ameaPresent'); box.sys = a.get('sysDesc') || ''; racName = a.get('hostname') || ''; try { localStorage.setItem('racName', racName); } catch { /* private window */ } } catch (e) { if (e.code === 'expired') return; }
  // The privileges of the session, as Dell's frame page writes them (also for a directory user); without that page, the user's
  // line in the list of users (a local user only). Without either, everything is offered and the iDRAC decides.
  if (!api.stopped) try {
    const r = await api.rights();
    if (r !== null) box.rights = r;
    else {
      const u = (await api.get(['user'])).list(null, 'user').find((x) => x.get('name') === api.user && x.get('enabled') === '1');
      if (u && /^\d+$/.test(u.get('privileges') || '')) box.rights = +u.get('privileges');
    }
  } catch (e) { if (e.code === 'expired') return; }
  draw();
}
async function logout() { clearTimeout(timer); turn++; await api.logout(); const off = api.stopped; message = () => `${t('You are logged out.')}${off ? ` ${t(ERR.stopped)}` : ''}`; showLogin(); }

// ---------------------------------------------------------------- frame
const arrows = (e, prev, next) => {
  const d = e.key === next ? 1 : e.key === prev ? -1 : 0;
  const all = [...e.currentTarget.querySelectorAll('a:not(.who)')].filter((x) => x.offsetParent); const i = all.indexOf(document.activeElement);
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : d && i >= 0 ? (i + d + all.length) % all.length : -1;
  if (to >= 0 && i >= 0) { e.preventDefault(); all[to].focus(); }
};
function draw(again) {
  if (!api.loggedIn) return showLogin();
  const { id } = route(); const place = placeOf(id); const top = id === 'about' || id === 'support';
  const role = box.rights === null ? '' : { 511: 'Administrator', 499: 'Operator', 1: 'Read only', 0: 'None' }[box.rights] || 'Custom';
  const link = (pid, text, on, cls) => h('a', { href: `#/${pid}`, 'aria-current': on ? 'page' : null, class: cls }, text);
  const tabs = place ? tabsOf(place.node) : []; const cur = place && tabs.find((x) => x.pages.some(([p]) => placeOf(p) === place)) || (place && tabsOf(place.node).find((x) => x.label === place.node.tabs[place.i].label));
  const subtree = (n) => h('li', {}, link(n.tabs[0].pages[0][0], t(n.label), place?.node === n));
  const tree = h('ul', {}, h('li', {}, link('sysSummary', t('System'), place?.node === TREE[0]), h('ul', {}, TREE.slice(1).map(subtree))));
  const menu = h('button', { class: 'menu', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'tree', onclick: () => { const on = document.body.classList.toggle('open'); menu.setAttribute('aria-expanded', on); } }, t('Menu'));
  document.body.classList.remove('open');
  app.replaceChildren(h('a', { class: 'skip', href: '#', onclick: (e) => { e.preventDefault(); document.querySelector('main h1')?.focus(); } }, t('Skip to the content')),
    h('header', { class: 'band' }, menu, h('a', { class: 'homelink', href: `#/${home}`, title: t(PAGES[home].title) }, h('span', { class: 'mark' }, mark), h('span', { class: 'name' }, h('b', {}, t('Remote Access Controller')), h('span', {}, 'iDRAC6 Enterprise'))), search.field(),
      h('nav', { class: 'top', 'aria-label': t('General') }, prefs(), h('a', { href: '#/support' }, t('Support')), h('a', { href: '#/about' }, t('About')), h('button', { class: 'lnk', type: 'button', onclick: logout }, t('Logout')))),
    h('div', { class: 'body' },
      h('nav', { id: 'tree', class: 'tree', 'aria-label': t('System tree'), onkeydown: (e) => arrows(e, 'ArrowUp', 'ArrowDown') }, h('a', { class: 'who', href: `#/${home}`, title: t(PAGES[home].title) }, h('b', {}, box.sys || t('System')), h('span', {}, api.user, role && `, ${t(role)}`)), tree, h('a', { class: 'classic', href: '/login.html' }, t('Original interface'))),
      h('div', { class: 'right' }, !top && place && [h('nav', { class: 'tabs', 'aria-label': t('Tabs'), onkeydown: (e) => arrows(e, 'ArrowLeft', 'ArrowRight') }, tabs.map((x) => link(x.pages[0][0], t(x.label), x === cur || x.label === cur?.label))),
        h('nav', { class: 'subtabs', 'aria-label': t('Second tabs'), onkeydown: (e) => arrows(e, 'ArrowLeft', 'ArrowRight') }, (cur?.pages || []).map(([p, l]) => link(p, t(l), placeOf(p) === place)))],
      h('div', { id: 'busy' }, h('i', { class: 'bar', 'aria-hidden': 'true' }), h('span', { role: 'status' })),
      h('main', { id: 'main' }, h('div', { id: 'banner', class: 'banner', role: 'alert' }), h('p', { id: 'landed', class: 'landed', role: 'status' }), h('div', { id: 'content' })))));
  if (again) { banner(said); landed(); } else if (api.stopped) banner(() => t(ERR[api.stopped] || ERR.stopped)); else said = null;
  document.documentElement.lang = tag(lang());
  for (const s of document.querySelectorAll('.tabs [aria-current], .subtabs [aria-current]')) s.parentElement.scrollLeft = s.offsetLeft - 40;
  if (id !== 'console') closeConsole();
  if (top) { landing = null; return staticPage(id); }
  if (id === 'console') { landing = null; return consolePage(); }
  if (again && last?.id === id && last.param === route().param && last.a) return repaint();
  void load(false);
}
function repaint() { const { id, param } = last; title(t(PAGES[id].title)); paint(PAGES[id], last.a, true, param); }

// ---------------------------------------------------------------- console
// console/console.js, mounted once and moved into each new frame; the relay listens on its own port (docs/console.md),
// read again before each connection: it may have been set to another one, or have moved.
let cons = null, openMedia = false;
function closeConsole() { if (cons) { cons.c?.close(); cons = null; } }
function consolePage() {
  clearTimeout(timer); turn++; const name = t('Virtual console'); title(name);
  const content = document.getElementById('content');
  if (!cons) {
    if (!document.querySelector('link[href="console/style.css"]')) document.head.append(h('link', { rel: 'stylesheet', href: 'console/style.css' }));
    const el = h('div', { class: 'consolebox' });
    const secure = location.protocol === 'https:';
    cons = { el, c: null };
    const me = cons;
    // console.js reads certUrl and the media's url when it needs them
    const o = { embedded: true, lang: lang(), certUrl: null, mediaUrl: null, mediaSettings: '#/vkvmconfig', openMedia };
    o.socket = demoSocket();
    const port = async () => {
      const p = (await relayState())?.port || RELAY_DEFAULT;
      o.certUrl = secure ? `https://${location.hostname}:${p}/` : null;
      /* no virtual media in the demo */
      return p;
    };
    // Dell's "Floppy emulation": the media panel says what a disk image will appear as.
    const floppy = async () => { try { const v = (await api.get(['vmFloppyEmul'], { auto: true })).get('vmFloppyEmul'); o.floppy = v === '1' ? true : v === '0' ? false : null; } catch { o.floppy = null; } };
    me.floppy = () => (can(64) ? floppy() : Promise.resolve());
    // Written as Dell's vkvmconfig.html does: every field of its form, the others as just read; then read again.
    o.canSetFloppy = () => can(2);
    o.setFloppy = async (on) => {
      const id = 'vkvmconfig', fields = fieldsOf(id);
      try {
        const a = await api.get(getsOf(PAGES[id]));
        const v = { ...baseOf(fields, a), vmFloppyEmul: on ? '1' : '0' };
        await api.set(build(id, fields, v));
        await floppy();
      } catch (e) { await floppy(); throw new Error(e.code ? errText(e) : e.message); }
      if (o.floppy !== on) throw new Error(t('The iDRAC kept the old value.'));
    };
    o.connect = async () => {
      const p = await port();
      try { return { url: relayUrl(p), login: await api.consoleTokens() }; } catch (e) { throw Object.assign(new Error(e.code), { code: e.code === 'expired' ? 'expired' : e.code }); }
    };
    void import('../console/console.js').then(async ({ mountConsole }) => {
      const { setLang } = await import('../console/i18n.js');
      await port();
      if (cons !== me) return;
      setLang(lang()); title(t('Virtual console'));
      me.c = mountConsole(el, o);
      void me.floppy().then(() => { if (cons === me) me.c.relang(); });
    }).catch((e) => { console.error(e); banner(() => t('The console page could not be loaded.')); });
  }
  content.replaceChildren(h('div', { class: 'head' }, h('h1', { tabindex: -1 }, t('Virtual console'))),
    h('div', { class: 'opts' }, h('b', {}, t('Other options:')), h('ul', { class: 'links' }, h('li', {}, h('a', { href: '#/vkvmconfig' }, t('Settings'))), h('li', {}, h('a', { href: '#/vkvm' }, t('Virtual console and virtual media'))))),
    cons.el);
  cons.el.style.setProperty('--i6c-top', `${Math.round(cons.el.getBoundingClientRect().top + scrollY + 16)}px`);
  // Back from another page: the setting may have changed there.
  if (cons.c) void Promise.all([import('../console/i18n.js'), cons.floppy()]).then(([{ setLang }]) => { setLang(lang()); title(t('Virtual console')); cons?.c?.relang(); });
}
// Dell's pages lead to #/console?ST1=..&ST2=..&user=.. : their session is taken, the tokens leave the address. After a single
// sign-on, Dell's frame leads to #/sso?ST1=..&ST2=.. (firmware/build.py sso): the session is taken, the user's name read from
// Dell's title page, then the home page. When single sign-on fails, Dell's pages lead to #/sso-failed: the login page says so.
function handoff() {
  if (location.hash === '#/sso-failed') { message = () => t('Single sign-on failed. Log in with a user name and password.'); history.replaceState(null, '', '#/'); return; }
  const m = /^#\/(console|sso)\?(.*)$/.exec(location.hash); if (!m) return;
  const q = new URLSearchParams(m[2]); openMedia = m[1] === 'console' && q.get('media') === '1';
  if (api.adopt(q.get('ST1') || '', q.get('ST2') || '', q.get('user') || '')) { box = { amea: null, sys: '', rights: null }; ssoName = m[1] === 'sso'; }
  history.replaceState(null, '', m[1] === 'sso' ? '#/' : '#/console');
}
let ssoName = false;

const PROJECT = 'https://github.com/Le-Syl21/idrac6-ng', DISCORD = 'https://discord.gg/T37DYHmt2j', SITE = 'https://le-syl21.github.io/idrac6-ng/';
function staticPage(id) {
  clearTimeout(timer); const me = ++turn; const name = t(id === 'about' ? 'About' : 'Support'); title(name);
  const content = document.getElementById('content');
  if (id !== 'about') return content.replaceChildren(h('h1', { tabindex: -1 }, name), h('p', {}, t('No support site is linked here. The documentation of the server is on the site of its maker.')));
  const out = (href, label) => h('a', { href, target: '_blank', rel: 'noopener' }, label);
  const version = h('dd', {}, '…');
  content.replaceChildren(h('h1', { tabindex: -1 }, name),
    h('dl', { class: 'about' }, h('dt', {}, t('Firmware')), version, h('dt', {}, t('Project')), h('dd', {}, 'idrac6-ng')),
    h('p', {}, t('These pages and the virtual console are written again from scratch in HTML5, with the organisation of the original pages: no Java, no ActiveX, no plug-in. The console reaches the iDRAC over a WebSocket, with keyboard, mouse and virtual media in the browser.')),
    h('p', {}, t('Everything the original pages do is done here, the firmware update and its rollback included. Dell’s own pages are still there:'), ' ', h('a', { href: '/login.html' }, t('Original interface')), '.'),
    h('p', {}, out(PROJECT, 'GitHub'), ' · ', out(DISCORD, 'Discord'), ' · ', out(lang() === 'fr' ? SITE + 'fr/' : SITE, t('Website'))));
  api.get(['fwVersion']).then((a) => { if (turn === me) version.textContent = a.get('fwVersion') || '?'; }, () => { if (turn === me) version.textContent = '?'; });
}

// ---------------------------------------------------------------- pages
let last = null; let step = 0; let collect = null;
async function load(auto, names) {
  clearTimeout(timer); const me = auto ? turn : ++turn; const { id, param } = route(); const page = PAGES[id];
  const content = document.getElementById('content');
  if (!auto) {
    if (landing && landing.page !== id) landing = null;
    if (!saving) outcome = null;
    stale = false;
    if (last?.id !== id || last?.param !== param) { form = null; step = landing?.step || 0; collect = null; }
    landed();
    title(t(page.title));
    // A refresh keeps the old values, dimmed; a new page shows its shape.
    if (!(last?.id === id && last?.param === param && content.querySelector('section:not(.skel *)'))) skeleton(page, content, param);
    content.setAttribute('aria-busy', 'true');
    banner(null);
  }
  if (page.param && !param) { location.hash = '#/users'; return; }
  const gets = names || (id === 'powergraph' && last?.id === id ? last.gets : getsOf(page, param));
  if (id === 'remotesyslog' && !auto) void relayState();   // the check of its port (forms.js)
  let a = NOTHING; const extra = [];
  try {
    if (gets.length) a = await api.get(gets, { auto, wanted: () => me === turn });
    if (me !== turn) return;
    last = { id, param, gets, a }; if (!auto) void help.follow(id, step);
    paint(page, a, auto, param, false, page.more?.length > 0);
    for (const more of auto ? (page.more || []).slice(0, 1) : page.more || []) {
      extra.push(await api.get(more, { auto, wanted: () => me === turn }));
      if (me !== turn) return;
      last.a = merge(a, extra); paint(page, last.a, true, param, false, extra.length < page.more.length);
    }
    if (me === turn) arrive(true);
    if (page.retry) void collecting(page, a, me, param);
  } catch (e) {
    if (me !== turn || e.code === 'expired' || e.code === 'cancelled') return;
    content.removeAttribute('aria-busy'); for (const e of content.querySelectorAll('.wait, .skel')) e.remove(); banner(() => errText(e)); landing = null;
    if (!auto && !content.querySelector('section')) paint(page, NOTHING, true, param, true);
    return;
  }
  if (page.poll && me === turn) timer = setTimeout(() => { if (me === turn && api.loggedIn) load(true); }, page.poll * 1000);
}
// The iDRAC makes its inventory on demand: GetInvConfig, its answer, then GetInv. Cfg_flag says that the collection
// is done. Again after a growing pause, 10 minutes at most, until Stop, another page or the end of the session.
const PAUSES = [5, 10, 20, 30], TOO_LONG = 600000;
async function collecting(page, a, me, param) {
  const empty = (x) => x.get('HW_inv_Empty') === '1' || x.get('SW_inv_Empty') === '1' || !x.has('HWINVs');
  if (!empty(a)) { collect = null; return; }
  const c = collect = { start: Date.now(), over: false, stop: null, n: 1, step: 'ask' };
  const now = (k, sec) => { c.step = k; c.sec = sec; const e = document.getElementById('collect-step'); if (e) e.textContent = stepText(c); };
  const here = () => me === turn && api.loggedIn && !api.stopped && collect === c;
  const left = () => here() && !c.over && Date.now() - c.start < TOO_LONG;
  const opt = { auto: true, wanted: () => here() && !c.over };
  let wake = () => {};
  const wait = (sec) => new Promise((ok) => { const id = setTimeout(ok, sec * 1000); wake = () => { clearTimeout(id); ok(); }; });
  c.stop = () => { c.over = true; wake(); paint(page, a, true, param); };
  const clock = setInterval(() => { if (!here() || c.over) { clearInterval(clock); return; } const e = document.getElementById('elapsed'); if (e) e.textContent = elapsed(c); }, 1000);
  paint(page, a, true, param);
  try {
    for (let n = 0; left(); n++) {
      const pause = PAUSES[Math.min(n, PAUSES.length - 1)];
      if (n) { now('pause', pause); await wait(pause); if (!left()) break; }
      c.n = n + 1; now('ask');
      const done = ['1', 'true'].includes((await api.get(page.retry, opt)).get('Cfg_flag'));
      if (!left()) break;
      if (!done) { now('made', pause); await wait(pause); if (!left()) break; }
      now('read');
      const r = await api.get(getsOf(page, param), opt);
      if (!here()) break;
      a = r; last.a = a;
      if (!empty(a)) { collect = null; paint(page, a, true, param); return; }
    }
  } catch (e) { if (here() && e.code !== 'expired' && e.code !== 'cancelled') banner(() => errText(e)); } finally { clearInterval(clock); }
  if (here()) { c.over = true; paint(page, a, true, param); }
}
const stepText = (c) => `${t('Attempt')} ${c.n}: ${t({ ask: 'asking the iDRAC to collect', made: 'the iDRAC is collecting, next reading in', read: 'reading the inventory', pause: 'nothing yet, next attempt in' }[c.step])}${c.sec ? ` ${c.sec} s` : ''}`;
const elapsed = (c) => { const s = Math.floor((Date.now() - c.start) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function merge(a, extra) {
  const r = a.root.cloneNode(true);
  for (const x of extra) for (const e of x.root.children) if (e.nodeName !== 'status') r.append(r.ownerDocument.importNode(e, true));
  return new Answer(r);
}

function skeleton(page, content, param) {
  const view = new View(ctx, NOTHING), secs = page.steps ? page.steps[0].sections : page.sections;
  content.replaceChildren(h('div', { class: 'head' }, h('h1', { tabindex: -1 }, t(page.title), param ? ` ${param}` : '')), h('p', { class: 'wait' }, t('Please wait...')),
    getsOf(page, param).length ? h('div', { class: 'skel', 'aria-hidden': 'true', inert: true }, page.jump && h('p', { class: 'jump' }, h('b', {}, t('Jump to:'))), page.options && h('div', { class: 'opts' }, h('b', {}, t('Other options:')), view.links(page.options.map((o) => ({ ...o, right: 0 })))), page.note && note(t(page.note)), secs.filter((x) => !x.show).map((x) => view.skeleton(x))) : '');
}
// more: another request of the page is still to come. fresh: what was typed is forgotten.
// kept: what was typed on the other steps of a wizard.
function paint(page, a, auto, param, failed, more, fresh, kept) {
  const content = document.getElementById('content'); if (!content) return; content.removeAttribute('aria-busy');
  const focusable = () => [...content.querySelectorAll('a,button,input,select,summary,[tabindex]')]; const at = focusable().indexOf(document.activeElement);
  const open = [...content.querySelectorAll('details')].map((d) => d.open); const shot = content.querySelector('img.shot[src]')?.src;
  const pid = route().id, edits = kept || (auto && !fresh && form?.id === pid ? form.edits() : null);
  form = hasForm(pid) && !failed ? new Form(pid, a, { can, amea: box.amea, get: (n) => a.get(n), param },
    { edits, busy: saving === pid, stale, outcome: outcome?.page === pid ? outcome : null, save, touched: () => { outcome = null; } }) : null;
  if (form) form.loading = !!more;
  const view = new View(ctx, a, '', setsOf(page), form); view.param = param; view.auto = auto; view.collect = collect && !collect.over ? { elapsed: elapsed(collect), stop: collect.stop, step: stepText(collect) } : null;
  const steps = page.steps; if (steps) step = Math.max(0, Math.min(step, steps.length - 1));
  const sections = steps ? steps[step].sections : page.sections;
  const jump = page.jump && sections.filter((s) => s.id && view.visible(s));
  const top = () => h('p', { class: 'top' }, h('button', { class: 'lnk', type: 'button', onclick: () => { scrollTo(0, 0); content.querySelector('h1').focus(); } }, t('Back to top')));
  const opts = (page.options || []).filter((o) => view.visible(o));
  const parts = [h('div', { class: 'head' }, h('h1', { tabindex: -1 }, t(page.title), param ? ` ${param}` : ''), h('span', { class: 'tools' },
    h('button', { type: 'button', class: 'round', title: t('Print'), 'aria-label': t('Print'), icon: 'print', onclick: () => print() }),
    h('button', { type: 'button', title: t('Refresh'), 'aria-label': t('Refresh'), class: 'round refresh', onclick: () => load(false) }, h('span', { class: 'ic', icon: 'refresh' }), ring()))),
  jump?.length ? h('p', { class: 'jump' }, h('b', {}, t('Jump to:')), jump.map((s) => h('button', { class: 'lnk', type: 'button', onclick: () => { const e = document.getElementById(`s-${s.id}`); e.scrollIntoView(); e.focus(); } }, t(s.title)))) : null,
  opts.length ? h('div', { class: 'opts' }, h('b', {}, t('Other options:')), view.links(opts)) : null,
  steps ? h('p', { class: 'step' }, h('b', {}, t(steps[step].title))) : null, page.note ? note(t(page.note)) : null];
  const list = sections.map((s) => view.section(s)).filter(Boolean); drawn = view.drawn;
  if (!failed) for (const s of list) { parts.push(s); if (jump?.length && s.id) parts.push(top()); }
  if (steps) {
    // A wizard with a form: what is typed goes from step to step; Next checks the step, as the original page does. A step
    // with when() is skipped when it says no (the schema of Active Directory chooses the last steps).
    const shown = (i) => !steps[i].when || !form || steps[i].when(form.values());
    const next = (d) => { let i = step + d; while (i >= 0 && i < steps.length && !shown(i)) i += d; return i >= 0 && i < steps.length ? i : step; };
    const move = (d) => {
      if (d > 0 && form && !form.checkStep(step)) return;
      const kept = form?.edits(); landing = null; landed(); step = next(d); paint(page, a, false, param, false, false, false, kept); content.querySelector('h1').focus(); void help.follow(route().id, step);
    };
    const isLast = next(1) === step, finish = !isLast ? [] : form ? form.bar('Finish') : [h('button', { class: 'btn', type: 'button', disabled: true, title: why('LDAPEnableMode') }, t('Finish'))];
    parts.push(h('div', { class: 'buttons' }, h('a', { class: 'btn grey', href: `#/${page.cancel}` }, t('Cancel')), step > 0 && h('button', { class: 'btn', type: 'button', onclick: () => move(-1) }, t('Back')),
      !isLast ? h('button', { class: 'btn main', type: 'button', onclick: () => move(1) }, t('Next')) : finish[0]), finish[1]);
  }
  if (list.some((s) => s.querySelector(form ? '[data-set][title]' : '[data-set]'))) parts.push(h('p', { class: 'foot' }, t(form ? 'Some greyed controls show a value that cannot be changed here yet; the others depend on another setting.' : 'Greyed controls show the current values: writing is not available yet.')));
  const held = landing?.focus && document.activeElement === landing.focus;
  content.replaceChildren(...parts.filter(Boolean)); form?.attach(content);
  if (at >= 0) (auto ? focusable()[at] : content.querySelector('h1'))?.focus({ preventScroll: true });
  content.querySelectorAll('details').forEach((d, i) => { d.open = !!open[i]; });
  if (shot && auto) { const i = content.querySelector('img.shot'); if (i) i.src = shot; }
  if (!failed) arrive(false, held);
  if (view.after && !failed) void view.after();
}

// ---------------------------------------------------------------- changes
// Where each name is on a page: its section and its label.
function labelOf(page, name, f) {
  let out = f?.label || name;
  const walk = (list, sec) => { for (const o of list || []) { if (o.set === name && o.label) out = sec && !/^\d+: /.test(o.label) ? `${t(sec)}: ${t(o.label)}` : t(o.label); } };
  for (const sec of page.sections || page.steps.flatMap((x) => x.sections)) { walk(sec.rows, sec.title); for (const line of sec.lines || []) walk(line, sec.title); }
  return out;
}
const items = (head, list) => [h('p', {}, head), list.length ? h('ul', {}, list.map((x) => h('li', {}, x))) : null];
// What a form or an action says was refused: a text, or a text and lines; a line may be [what, why].
const refusal = (r) => { const [head, ...rest] = [r].flat(); return items(t(head), rest.map((x) => (Array.isArray(x) ? x.map((y) => t(y)).join(': ') : t(x)))); };
// at: the button of the action that was used, to show the outcome next to it.
const told = (id, kind, say, at) => { outcome = say ? { page: id, kind, say, at } : null; if (form?.id === id) form.tell(outcome); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
// What a form of several requests (forms.js run) may do: the requests of api.js, one after the other.
const io = { set: (q, o) => api.set(q, o), get: (n, o) => api.get(n, o), chuser: (body) => api.chuser(body), csr: (q) => api.csr(q), text: (path) => api.text(path), wait: sleep,
  upload: (script, parts) => api.upload(script, parts), afterCert: () => api.afterCert(),
  // A file made of an answer, saved by the browser.
  save: (name, text) => { const u = URL.createObjectURL(new Blob([text], { type: 'text/plain' })), a = h('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); } };
async function readPage(page, param) {
  const a = await api.get(getsOf(page, param)), extra = [];
  for (const more of page.more || []) extra.push(await api.get(more));
  return extra.length ? merge(a, extra) : a;
}
// Checks, confirmation, one set, then the reading of the page, compared with what was sent.
async function save() {
  const f = form; if (!f || saving || busy) return;
  const { id, param } = route(), page = PAGES[id], me = turn, here = () => me === turn && route().id === id && api.loggedIn;
  // A wizard: what is wrong may be on another step.
  if (!f.check()) { if (f.unseen.length) told(id, 'err', () => items(t('Not saved.'), f.unseen.map(([k, m]) => (k ? `${labelOf(page, k, f.byName.get(k))}: ${t(m)}` : t(m))))); return; }
  const lost = f.missing();
  if (lost.length) { told(id, 'err', () => items(t('The iDRAC did not give every value that this page has to send, or gave one that the page does not know: nothing was sent.'), lost.map((n) => labelOf(page, n, f.byName.get(n))))); return; }
  let v = f.values(), asks = f.asks(); const { base, fields } = f, end = () => { if (saving === id) saving = null; };
  if (f.def.before) {
    saving = id; told(id, 'busy', () => h('span', {}, t('Saving...')));
    let r; try { r = await f.def.before(v, base, (n) => api.get(n), last.a); } catch (e) { end(); if (e.code !== 'expired' && here()) told(id, 'err', () => items(t('Not saved.'), [errText(e)])); return; }
    end(); if (!here()) return;
    if (r.stop) { told(id, 'err', () => items(t('Not saved.'), [t(r.stop)])); return; }
    v = r.v || v; asks = [...asks, ...(r.ask || [])]; told(id, null, null);
  }
  if (asks.length && !(await ask(asks))) { if (here()) told(id, null, null); return; }
  if (!here() || saving) return;
  const query = f.def.run ? null : build(id, fields, v, f.env);
  saving = id; told(id, 'busy', () => h('span', {}, t('Saving...')));
  const fail = (say, kind = 'err') => {
    end(); if (!api.loggedIn) return;
    if (route().id !== id) { banner(() => `${t(page.title)}: ${t(say[0])}`); return; }
    if (form?.id === id) { form.stale = stale; }
    told(id, kind, () => items(t(say[0]), say.slice(1).map((x) => (typeof x === 'function' ? x() : t(x)))));
  };
  let answer, refused;
  try {
    // run: several requests; it says what was refused, or nothing.
    if (f.def.run) refused = await f.def.run(v, base, io, f.env);
    else { answer = await api.set(query, { answers: f.def.answers }); refused = f.def.after?.(v, answer); }
  } catch (e) {
    if (e.code === 'expired') { end(); return; }
    const unsent = ['readonly', 'refused', 'cancelled', 'stopped', 'server'].includes(e.code) && !e.partly;
    stale = !unsent; fail(unsent ? ['Not saved.', () => errText(e)] : ['The answer was lost: the settings may have been saved or not. Refresh the page to see them.', () => errText(e)]); return;
  }
  // The original page shows another page then: the summary of what was chosen.
  const next = !refused && f.def.go?.(v);
  if (next) { end(); if (route().id === id) location.hash = `#/${next}`; return; }
  if (f.def.noRead) {
    end(); if (route().id !== id) return;
    outcome = { page: id, kind: 'ok', say: () => items(t('Sent. The iDRAC has no reading to check it with.'), []) };
    paint(page, last.a, true, param, false, false, true); form?.tell(outcome); return;
  }
  let a; try { a = getsOf(page, param).length ? await readPage(page, param) : last.a; } catch (e) {
    if (e.code === 'expired') { end(); return; }
    stale = true; fail([[refused].flat()[0] || 'Saved, but the settings could not be read again. Refresh the page to see them.', () => errText(e)], 'warn'); return;
  }
  end(); if (route().id !== id || !api.loggedIn) return;
  const read = baseOf(fieldsOf(id, a, f.env), a), diff = f.def.noCompare ? [] : differences(id, fields, v, read), by = f.byName;
  outcome = refused ? { page: id, kind: 'err', say: () => (Array.isArray(refused) ? refusal(refused) : items(t('Not saved.'), [t(refused)])) }
    : diff.length ? { page: id, kind: 'warn', say: () => items(t('Sent, but the iDRAC gives other values back:'), diff.map((n) => (by.get(n).secret ? labelOf(page, n, by.get(n)) : `${labelOf(page, n, by.get(n))}: ${t('sent')} ${v[n] || '""'}, ${t('read back')} ${read[n] ?? t('No answer')}`))) }
      : { page: id, kind: 'ok', say: () => items(t(f.def.say || 'Saved.'), []) };
  if (last?.id === id) last.a = a;
  paint(page, a, true, param, false, false, true); form?.tell(outcome);
}

// An action of the page (forms.js actions): checks, confirmation, its request, then the page read again.
// arg: the line of the button (a session, a destination...). own: the other fields of the form are not checked.
async function act(name, arg) {
  const f = form; if (!f || saving || busy) return;
  const { id, param } = route(), page = PAGES[id], a = f.def.actions[name], me = turn, here = () => me === turn && route().id === id && api.loggedIn;
  const at = arg === undefined ? name : `${name}#${arg}`;
  if (!a.own && !f.check()) return;
  const v = f.values(), stop = a.check?.(v, arg, f.env);
  if (stop) { told(id, 'err', () => items(t('Not sent.'), [t(stop)]), at); return; }
  const asks = (a.confirm?.(v, f.base, arg, f.env) || []).filter(Boolean);
  if (asks.length && !(await ask(asks))) return;
  if (!here() || saving) return;
  saving = id; told(id, 'busy', () => h('span', {}, t('Saving...')), at);
  const end = () => { if (saving === id) saving = null; };
  let refused;
  try {
    if (a.run) refused = await a.run(v, arg, io, f.env);
    else { const answer = await api.set(a.build(v, arg, f.env), { answers: a.answers }); refused = a.after?.(answer, v, arg); }
  } catch (e) {
    end(); if (e.code === 'expired' || !here()) return;
    told(id, 'err', () => items(t(['readonly', 'refused', 'cancelled', 'stopped', 'server'].includes(e.code) && !e.partly ? 'Not sent.' : 'The answer was lost: the request may have been carried out or not. Refresh the page to see.'), [errText(e)]), at); return;
  }
  // The iDRAC restarts: this session is gone with it, nothing more is asked.
  if (a.reset && !refused) { end(); clearTimeout(timer); turn++; api.forget(); message = () => t('The iDRAC is restarting. It can be reached again after a few minutes: log in again then.'); showLogin(); return; }
  try {
    if (a.wait) await sleep(a.wait);
    for (let i = 0; a.poll && i < 30 && here(); i++) {
      if ((await api.get([a.poll])).get(a.poll) !== '1') break;
      await sleep(2000);
    }
    // A page that reads nothing (the directory tests) is only drawn again.
    const r = getsOf(page, param).length ? await readPage(page, param) : last.a; end(); if (!here()) return;
    last = { id, param, gets: getsOf(page, param), a: r };
    outcome = { page: id, at, kind: refused ? 'err' : 'ok', say: () => refusal(refused || a.say || 'Sent.') };
    paint(page, r, true, param, false, false, !a.keep); form?.tell(outcome);
  } catch (e) { end(); if (e.code !== 'expired' && here()) told(id, 'warn', () => items(t([refused].flat()[0] || 'Sent, but the page could not be read again. Refresh it.'), [errText(e)]), at); }
}

// ---------------------------------------------------------------- search
// The place that was chosen: its page is opened as by any link, then the row is shown, once it is drawn.
let landing = null, hitTimer = 0, drawn = new Map();
const open = (id) => { const p = placeOf(id); return !!p && tabsOf(p.node).some((x) => x.label === p.node.tabs[p.i].label && x.pages.some(([y]) => placeOf(y) === p)); };
const search = new Search({ t, lang, langs, reach: open, go: (e) => {
  landing = { ...e, el: null, until: 0 }; const { id } = route();
  if (id !== e.page || !api.loggedIn) { location.hash = `#/${e.page}`; return; }
  landed(); if (!last?.a || last.id !== id) return;
  if (PAGES[id].steps && step !== e.step) { step = e.step; paint(PAGES[id], last.a, false, ''); void help.follow(id, step); }
  arrive(busy === 0);
}, help: (id) => void help.open(route().id, step, id) });
function landed() { const e = document.getElementById('landed'); if (e) e.textContent = landing?.why ? t(landing.why) : ''; }
// end: nothing more is to be drawn. held: the row had the focus before the page was drawn again.
function arrive(end, held) {
  if (!landing || landing.page !== route().id) return;
  const first = !landing.el; const content = document.getElementById('content');
  let { el, exact } = locate(landing, drawn, t);
  if (!el?.isConnected) el = null;
  if (landing.other) exact = false;
  if (!exact && !end) return;
  el ||= content.querySelector(landing.other ? 'section' : 'h1'); landing.el = el;
  if (!exact) { landing.why = landing.other ? 'Choose a user first.' : 'This setting is not shown on this machine.'; landed(); }
  else if (landing.why && !landing.other) { landing.why = ''; landed(); }
  if (first || held) { const f = landing.focus = el.disabled ? el.parentElement : el; if (f.tabIndex < 0) f.setAttribute('tabindex', '-1'); f.focus({ preventScroll: true }); }
  if (first) {
    landing.until = Date.now() + 3000; el.scrollIntoView({ block: el.offsetHeight > innerHeight * 0.7 ? 'start' : 'center' });
    const off = () => { for (const x of document.querySelectorAll('.hit')) x.classList.remove('hit'); }; off(); clearTimeout(hitTimer); hitTimer = setTimeout(off, 3000);
  }
  if (Date.now() < landing.until) el.classList.add('hit');
}

// ---------------------------------------------------------------- start
addEventListener('hashchange', () => {
  if (/^#\/(console|sso)\?|^#\/sso-failed$/.test(location.hash)) { handoff(); if (api.loggedIn) void start(); else showLogin(); return; }
  if (cons?.c?.busy() && route().id !== 'console' && !confirm(t('Leave the console? Virtual media attached from this page is detached, and a recording stops.'))) { history.replaceState(null, '', '#/console'); return; }
  if (!api.loggedIn) return; draw(); if (landing?.el) return; const c = document.querySelector('main h1'); c?.focus({ preventScroll: true }); scrollTo(0, 0); });
theme(keep.get('theme'));
await langs.init();
document.documentElement.lang = tag(lang());
handoff();
if (api.loggedIn) void start(); else showLogin();
// The other packs, then the bar again if there are more languages: a later switch needs no request.
await langs.all();
for (const b of document.querySelectorAll('.langbar')) if (!b.contains(document.activeElement)) b.replaceWith(bar());
