// Search of a setting by its name. The index comes from the definition of the pages only: no request, and no value
// of the iDRAC is ever in it. Labels are matched in the current language and in English, data names as they are.
import { PAGES, TREE } from './pages.js';
import { LABELS } from './custom.js';
import { h } from './render.js';
import { tag } from './langs.js';

// Other words for a place: page id, or English label. Short on purpose; both cases are folded like the rest.
export const SYNONYMS = {
  network: 'ip address ethernet lan adresse dirección', users: 'account password compte mot de passe konto kennwort passwort cuenta contraseña パスワード アカウント 密码 帐户',
  'Change password': 'mot de passe', powercontrol: 'reboot restart shutdown redémarrer éteindre allumer neu starten ausschalten reiniciar apagar 再起動 重启 关机', 'Reset the iDRAC': 'reboot restart redémarrer neu starten reiniciar 再起動 重启',
  sel: 'journal events', vkvm: 'kvm remote screen écran bildschirm pantalla 画面 屏幕', vkvmconfig: 'kvm remote screen', remotefileshr: 'iso nfs cifs smb nas', firstboot: 'boot order pxe usb',
  fwupdate: 'upgrade', ssl: 'https tls certificate', sslupload: 'https tls', dirservice: 'ldap ad domain', identify: 'led blink locate', lpefemail: 'mail smtp courriel', lpefdest: 'snmp trap password mot de passe', 'Community string': 'snmp password mot de passe',
  'SNMP community name': 'password mot de passe', 'Encryption key': 'ipmi password mot de passe', sessions: 'logged in connected connecté', sol: 'sol console', remotesyslog: 'log server', temperatures: 'heat chaleur', powermonitor: 'watt consumption', sysinfo: 'serial number service tag',
};

// Lower case, no accents, full width letters as plain ones; the marks of Japanese kana stay (they make other letters).
export const fold = (s) => String(s ?? '').normalize('NFKC').normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC').toLowerCase().replace(/ß/g, 'ss').replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[’ʼ`]/g, "'");
const words = (s) => s.split(/[^\p{L}\p{N}_]+/u).filter(Boolean);
const listed = new Map();
for (const node of TREE) for (const tab of node.tabs) for (const [id, label] of tab.pages) listed.set(id, { node, tab, label });

// Entries: { page, step, label, path (labels), names, refs (parts of the definition), text (a label inside it), kind }.
export function build() {
  const out = new Map();
  const add = (e) => {
    if (!/\p{L}/u.test(e.label || '')) return;
    const k = [e.page, e.step, ...e.path, e.kind === 'page' ? 'page' : '', e.pre, e.label].join('\n'), old = out.get(k);
    if (old) { old.names.push(...e.names); old.refs.push(...e.refs); } else out.set(k, e);
  };
  const namesOf = (o) => [o.get, o.set, o.csv, ...(o.also || []), ...(o.read || [])].flat().filter((x) => typeof x === 'string');
  for (const [id, page] of Object.entries(PAGES)) {
    // Pages that need a number (a user): the first page above that does not.
    let cur = null, target = id; while (PAGES[target].param) target = PAGES[target].parent;
    const up = []; let top = id; while (top && !listed.has(top)) { if (top !== id) up.unshift(PAGES[top].title); top = PAGES[top].parent; }
    const { node, tab, label } = listed.get(top);
    const base = [node.label, tab.label, ...(label === tab.label || label === node.label ? [] : [label]), ...up].filter((x, i, a) => a.indexOf(x) === i);
    const mine = listed.has(id) ? base : [...base, page.title];
    const put = (lab, path, o = {}) => add({ page: target, own: id, step: 0, label: lab, path: [...mine, ...path].filter((x, i, a) => x && a.indexOf(x) === i), names: [], refs: [], kind: 'field', sec: cur, other: target !== id, ...o });
    add({ page: target, own: id, step: 0, label: page.title, alt: listed.has(id) ? label : undefined, path: listed.has(id) ? [node.label, tab.label].filter((x, i) => !i || x !== page.title) : base, names: [id], refs: [], kind: 'page', other: target !== id });
    const buttons = (list, path, step) => { for (const b of list || []) if (!(b.to && (b.plain || PAGES[b.to].title === b.label))) put(b.label, path, { step, names: namesOf(b), refs: [b], kind: 'button' }); };
    const rows = (list, path, step, outer) => {
      let group = null;
      for (const o of list || []) {
        if (o.head) { group = o.head; put(o.head, path, { step, refs: [o], kind: 'section' }); continue; }
        const at = [...path, group].filter(Boolean), pre = typeof o.pre === 'string' ? o.pre : '', refs = outer ? [outer] : [o], text = outer ? o.label : undefined;
        if (o.label) put(o.label, at, { step, pre, names: namesOf(o), refs, text, kind: o.ctl ? 'control' : 'field' });
        if (o.ctl && o.options) for (const p of Array.isArray(o.options) ? o.options : Object.entries(o.options)) put(p[1], [...at, o.label], { step, names: namesOf(o), refs, text, kind: 'choice' });
      }
    };
    const sections = (list, step, above) => {
      for (const s of list || []) {
        if (s.panels) { sections(s.panels, step, above); continue; }
        cur = s; const path = [...above, s.title].filter(Boolean);
        if (s.title) put(s.title, above, { step, refs: [s], kind: 'section', names: [s.pre, s.list].filter(Boolean) });
        rows(s.rows, path, step);
        for (const [l, n] of s.list && !s.custom ? s.cols || [] : []) put(l, path, { step, names: [n], refs: [s], text: l, kind: 'column' });
        if (s.grid) {
          s.grid.forEach((l, j) => { if (l !== 'Attribute') put(l, path, { step, names: s.lines.flatMap((x) => (x[j] && !x[j].label ? namesOf(x[j]) : [])), refs: [s], text: l, kind: 'column' }); });
          for (const line of s.lines) for (const [j, o] of line.entries()) {
            const all = line.flatMap(namesOf);
            if (o.text !== undefined && j === 0) put(o.text, path, { step, names: all, refs: [...line] });
            else if (o.label) put(o.label, path, { step, names: namesOf(o), refs: [...line], kind: o.button ? 'button' : 'control' });
          }
        }
        if (s.custom) for (const c of LABELS[s.custom] || []) {
          if (Array.isArray(c[1])) { put(c[0], path, { step, refs: [s], text: c[0], kind: 'section' }); rows(c[1], [...path, c[0]], step, s); }
          else put(c[0], [...path, c[2]], { step, names: c[1] ? c[1].split(' ') : [], refs: [s], text: c[0] });
        }
        for (const l of [...(s.links || []), ...(s.choice || []), ...(s.options || [])]) if (!l.to || PAGES[l.to].title !== l.label) put(l.label, path, { step, names: namesOf(l), refs: [l], kind: 'button' });
        buttons(s.buttons, path, step);
      }
    };
    buttons(page.options, [], 0);
    if (page.steps) page.steps.forEach((x, i) => sections(x.sections, i, [x.title])); else sections(page.sections, 0, []);
  }
  for (const node of TREE) for (const tab of node.tabs) if (node.tabs.length > 1 && !tab.pages.some(([, l]) => l === tab.label)) add({ page: tab.pages[0][0], own: tab.pages[0][0], step: 0, label: tab.label, path: [node.label], names: [], refs: [], kind: 'page', pre: 'tab' });
  return [...out.values()];
}

const RANK = { page: 8, section: 5, control: 7, field: 4, column: 2, button: 1, choice: 0 };
const isCjk = (s) => /[぀-ヿ㐀-鿿豈-﫿]/.test(s);
export class Index {
  constructor(entries = build()) { this.entries = entries; this.texts = new Map(); }
  // Folded texts of the entries in a language, with the English ones; made once.
  #of(lang, t) {
    if (this.texts.has(lang)) return this.texts.get(lang);
    const f = this.entries.map((e) => {
      const labels = [e.label, e.alt].filter(Boolean).flatMap((x) => [`${e.pre && e.pre !== 'tab' ? `${e.pre} ` : ''}${t(x)}`, x]).map(fold);
      return { labels: [...new Set(labels)], path: fold([...e.path.map(t), ...e.path].join(' ')), names: fold(e.names.join(' ')), syn: words(fold([SYNONYMS[e.kind === 'page' && e.pre !== 'tab' ? e.own : ''], SYNONYMS[e.label]].filter(Boolean).join(' '))) };
    });
    for (const x of f) { x.lw = x.labels.map(words); x.pw = words(x.path); x.nw = words(x.names); }
    this.texts.set(lang, f); return f;
  }
  // Every word has to be somewhere, one of them at least in the label, a data name or a synonym.
  find(query, lang, t, allowed = () => true) {
    const q = fold(String(query).slice(0, 100)), w = words(q).slice(0, 8); if (!w.length) return [];
    const f = this.#of(lang, t), out = [];
    for (let i = 0; i < f.length; i++) {
      const x = f[i]; let score = 0, own = 0, ok = true;
      for (const k of w) {
        const mid = k.length > 2 || isCjk(k); let s = 0;
        for (const l of x.lw) s = Math.max(s, l.includes(k) ? 110 : l.some((y) => y.startsWith(k)) ? 80 : 0);
        if (!s && mid && x.labels.some((l) => l.includes(k))) s = isCjk(k) ? 70 : 30;
        if (!s && x.nw.some((y) => y === k)) s = 100;
        if (!s && k.length > 1 && x.nw.some((y) => y.startsWith(k))) s = 45;
        if (!s && k.length > 3 && x.names.includes(k)) s = 22;
        if (s < 60 && x.syn.some((y) => y.startsWith(k) || (isCjk(k) && y.includes(k)))) s = 60;
        if (s) own++;
        else if (x.pw.some((y) => y.startsWith(k))) s = 12;
        else if (mid && x.path.includes(k)) s = 5;
        if (!s) { ok = false; break; }
        score += s;
      }
      if (!ok || !own || !allowed(this.entries[i].page)) continue;
      const whole = x.labels.some((l) => l === q.trim()) ? 60 : x.labels.some((l) => l.startsWith(q.trim())) ? 25 : 0;
      out.push({ e: this.entries[i], score: score + whole + RANK[this.entries[i].kind] - Math.min(20, x.labels[0].length / 8), i });
    }
    return out.sort((a, b) => b.score - a.score || a.i - b.i).map((x) => x.e);
  }
}
// Help pages by their titles, which are in the index of the packs.
export function findHelp(query, titles, lang) {
  const w = words(fold(String(query).slice(0, 100))).slice(0, 8); if (!w.length || !titles) return [];
  const cur = titles[lang] || titles.en || {}, en = titles.en || {}, out = [];
  for (const [id, title] of Object.entries(cur)) {
    if (!/^\w{1,60}$/.test(id) || typeof title !== 'string') continue;
    const x = fold(`${title} ${typeof en[id] === 'string' ? en[id] : ''}`), l = words(x);
    if (w.every((k) => l.some((y) => y.startsWith(k)) || (isCjk(k) && x.includes(k)))) out.push({ id, title });
  }
  return out;
}

// The element of an entry on the page that is drawn: the row, or the nearest thing (exact: false).
export function locate(e, drawn, t) {
  for (const ref of e.refs) {
    const el = drawn.get(ref); if (!el) continue;
    if (!e.text) return { el, exact: e.kind !== 'choice' || el.textContent.includes(t(e.label)) };
    const want = t(e.text), all = [...el.querySelectorAll('th, td, label, button, a, option, h2, h3, p')];
    const hit = all.find((x) => x.textContent.trim() === want) || all.find((x) => x.textContent.trim().startsWith(want));
    if (hit) return { el: hit.localName === 'th' && hit.closest('thead') ? hit : hit.closest('tr, p') || hit.closest('.sh') || hit, exact: true };
    return { el, exact: false };
  }
  return { el: drawn.get(e.sec) || null, exact: !e.refs.length };
}

const MAX = 60;
// The field of the header: combobox with a list. On narrow pages a button unfolds it.
export class Search {
  constructor({ t, lang, langs, reach, go, help }) {
    Object.assign(this, { t, lang, langs, reach, go, help, index: null, options: [], at: -1 });
    addEventListener('pointerdown', (e) => { if (this.box && !this.box.contains(e.target)) this.hide(); }, true);
    addEventListener('keydown', (e) => {
      const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey, k = e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
      if ((!slash && !k) || e.defaultPrevented || !this.box?.isConnected) return;
      if (e.target instanceof Element && e.target.closest('input:not([type=checkbox]):not([type=radio]):not([type=file]),select,textarea,[contenteditable]')) return;
      e.preventDefault(); this.show();
    });
  }
  field() {
    const { t } = this, name = t('Search a setting');
    this.list = h('div', { id: 'search-list', class: 'searchlist', role: 'listbox', 'aria-label': name, hidden: true });
    this.status = h('p', { class: 'searchcount', role: 'status' });
    this.input = h('input', { id: 'search', type: 'search', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'search-list', 'aria-autocomplete': 'list', 'aria-label': name, 'aria-keyshortcuts': '/ Control+K', title: `${name} (/, Ctrl+K)`,
      placeholder: name, autocomplete: 'off', spellcheck: 'false', autocapitalize: 'none', enterkeyhint: 'go', maxlength: 100, oninput: () => this.update(), onfocus: () => { if (this.input.value.trim()) this.update(); }, onkeydown: (e) => this.#key(e) });
    this.button = h('button', { type: 'button', class: 'searchbtn', 'aria-label': name, title: name, 'aria-expanded': 'false', 'aria-controls': 'searchbox', icon: 'search', onclick: () => (this.box.classList.contains('open') ? this.hide(true) : this.show()) });
    this.box = h('div', { class: 'search', role: 'search', onfocusout: (e) => { if (e.relatedTarget && !this.box.contains(e.relatedTarget)) this.hide(); } },
      this.button, h('div', { id: 'searchbox', class: 'searchbox' }, h('span', { class: 'searchicon', icon: 'search' }), this.input, h('div', { class: 'searchdrop', onmousedown: (e) => e.preventDefault() }, this.status, this.list)));
    return this.box;
  }
  show() { this.from = document.activeElement; this.box.classList.add('open'); this.button.setAttribute('aria-expanded', 'true'); this.input.focus(); this.input.select(); }
  hide(back) {
    this.box.classList.remove('open'); this.button.setAttribute('aria-expanded', 'false'); this.close();
    if (!back) return;
    const f = this.from; this.from = null; (this.button.offsetParent ? this.button : f?.isConnected && f !== document.body ? f : document.querySelector('main h1'))?.focus({ preventScroll: true });
  }
  close() { this.options = []; this.at = -1; this.list.replaceChildren(); this.list.hidden = true; this.status.textContent = ''; this.input.setAttribute('aria-expanded', 'false'); this.input.removeAttribute('aria-activedescendant'); }
  update() {
    const { t } = this, q = this.input.value;
    if (!words(fold(q)).length) { this.close(); return; }
    this.index ||= new Index();
    const lang = this.lang(), found = this.index.find(q, lang, t, this.reach), helps = findHelp(q, this.langs.index?.titles, lang).slice(0, 8);
    const option = (title, path, run, o = {}) => { const e = h('div', { id: `opt-${this.options.length}`, role: 'option', 'aria-selected': 'false', class: 'opt', onclick: () => this.choose(e) }, h('b', { lang: o.lang }, title), path && h('span', {}, path)); this.options.push({ e, run }); return e; };
    const group = (id, title, kids) => kids.length && h('div', { role: 'group', 'aria-labelledby': id }, h('div', { id, class: 'optgroup', role: 'presentation' }, title), kids);
    this.options = [];
    const label = (e) => `${e.pre && e.pre !== 'tab' ? `${e.pre} ` : ''}${t(e.alt || e.label)}`;
    const a = found.slice(0, MAX).map((e) => option(label(e), e.path.map((x) => t(x)).join(' › '), () => this.go(e)));
    const b = helps.map((x) => option(x.title, '', () => this.help(x.id), { lang: tag(this.langs.index.titles[lang] ? lang : 'en') }));
    this.list.replaceChildren(...[group('search-g1', t('Settings'), a), group('search-g2', t('Help'), b)].filter(Boolean));
    const n = found.length + helps.length;
    this.status.textContent = n ? `${t(`${n} ${n === 1 ? 'result' : 'results'}`)}${found.length > MAX ? `. ${t('Not all are shown: add a word.')}` : ''}` : t('Nothing found.');
    this.list.hidden = !n; this.input.setAttribute('aria-expanded', String(!!n));
    this.mark(n ? 0 : -1);
  }
  mark(i) {
    this.options[this.at]?.e.setAttribute('aria-selected', 'false'); this.at = i; const o = this.options[i];
    if (!o) { this.input.removeAttribute('aria-activedescendant'); return; }
    o.e.setAttribute('aria-selected', 'true'); this.input.setAttribute('aria-activedescendant', o.e.id);
    if (i === 0) this.list.scrollTop = 0; else o.e.scrollIntoView({ block: 'nearest' });
  }
  choose(e) { const o = this.options.find((x) => x.e === e); if (!o) return; this.hide(true); this.input.value = ''; o.run(); }
  #key(e) {
    const n = this.options.length;
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!n) this.update(); else this.mark((this.at + (e.key === 'ArrowDown' ? 1 : -1) + n) % n); }
    else if (e.key === 'Enter') { e.preventDefault(); if (this.options[this.at]) this.choose(this.options[this.at].e); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (this.status.textContent) this.close(); else { this.input.value = ''; this.hide(true); } }
  }
}
