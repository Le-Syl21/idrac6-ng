// The help: a panel beside the page, or the whole width on a phone. The texts are made by langpack/import.py.
// They are cleaned there, and once more here: the parsed document is never put in the page, only copies of the
// elements of the list below are. No innerHTML, no style, works under script-src 'self'; style-src 'self'.
import { fetchJson, tag } from './langs.js';

const OK = new Set(['p', 'ul', 'ol', 'li', 'table', 'tbody', 'tr', 'td', 'th', 'h2', 'h3', 'div', 'blockquote', 'b', 'i', 'code', 'sup', 'sub', 'br', 'a', 'span']);
const CLS = new Set(['note', 'where', 'ok', 'warn', 'crit', 'unk']);
const MARK = { ok: '✓', warn: '!', crit: '✕', unk: '?' };
const el = (name, at = {}, ...kids) => {
  const e = document.createElement(name);
  for (const [k, v] of Object.entries(at)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== null && v !== false && v !== undefined) e.setAttribute(k, v);
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false)); return e;
};

// Copies of the allowed elements of a fragment, with new ids. go(id): a link to another help page.
export function safe(htmlText, go, prefix = 'help-') {
  const out = document.createDocumentFragment(); let left = 20000;
  const copy = (from, to, depth) => {
    for (const n of from.childNodes) {
      if (--left < 0 || depth > 60) return;
      if (n.nodeType === 3) { to.append(n.data); continue; }
      if (n.nodeType !== 1) continue;
      const name = n.localName;
      if (n.namespaceURI !== 'http://www.w3.org/1999/xhtml' || ['script', 'style', 'template', 'iframe', 'object', 'noscript', 'textarea', 'title'].includes(name)) continue;
      if (!OK.has(name)) { copy(n, to, depth + 1); continue; }
      const e = document.createElement(name), c = n.getAttribute('class');
      if (CLS.has(c)) { e.className = c; if (MARK[c]) { e.textContent = MARK[c]; e.setAttribute('aria-hidden', 'true'); } }
      const id = n.getAttribute('id'); if (/^h-[\w-]{1,60}$/.test(id || '')) e.id = prefix + id;
      for (const [a, re] of [['colspan', /^\d{1,2}$/], ['rowspan', /^\d{1,2}$/], ['start', /^\d{1,3}$/], ['value', /^\d{1,3}$/], ['scope', /^(row|col)$/]]) { const v = n.getAttribute(a); if (v && re.test(v)) e.setAttribute(a, v); }
      if (name === 'a') {
        const to2 = n.getAttribute('data-help'), href = n.getAttribute('href') || '';
        if (/^\w{1,60}$/.test(to2 || '')) { e.setAttribute('href', '#'); e.addEventListener('click', (ev) => { ev.preventDefault(); go(to2); }); }
        else if (/^#h-[\w-]{1,60}$/.test(href)) { e.setAttribute('href', '#'); const target = prefix + href.slice(1); e.addEventListener('click', (ev) => { ev.preventDefault(); jump(document.getElementById(target)); }); }
        else { copy(n, to, depth + 1); continue; }
      }
      to.append(e); copy(n, e, depth + 1);
    }
  };
  copy(new DOMParser().parseFromString(htmlText, 'text/html').body, out, 0);
  return out;
}
function jump(e) { if (!e) return; e.tabIndex = -1; e.scrollIntoView({ block: 'start' }); e.focus({ preventScroll: true }); }
const fold = (s) => s.normalize('NFKC').toLowerCase();
const plain = (h) => { const b = new DOMParser().parseFromString(h.replace(/<\/(p|li|td|th|tr|h2|h3|div)>|<br>/g, ' $&'), 'text/html').body; return b.textContent.replace(/\s+/g, ' ').trim(); };

export class Help {
  // langs: a Langs (its index gives the pages), t: the texts of our pages, host: where the panel stands.
  constructor({ langs, t, host = document.body, closed = () => {} }) {
    this.langs = langs; this.t = t; this.host = host; this.closed = closed; this.docs = new Map(); this.id = null; this.page = null; this.trail = [];
  }
  get available() { return (this.langs.index?.help || []).length > 0; }
  // Help pages of one of our pages: the one of the step first.
  for(page, step = 0) {
    const l = this.langs.index?.pages?.[page]; if (!Array.isArray(l) || !l.length) return [];
    const first = l[Math.min(step, l.length - 1)]; return [first, ...l.filter((x, i) => x !== first && l.indexOf(x) === i)];
  }
  async doc() {
    const have = this.langs.index?.help || [], code = have.includes(this.langs.current) ? this.langs.current : 'en';
    if (!have.includes(code)) return null;
    if (!this.docs.has(code)) {
      const d = await fetchJson(`${this.langs.base}help/${code}.json`); const pages = new Map();
      for (const [k, p] of Object.entries(d.pages || {})) if (/^\w{1,60}$/.test(k) && typeof p?.t === 'string' && typeof p?.h === 'string') pages.set(k, p);
      this.docs.set(code, { code, pages });
    }
    return this.docs.get(code);
  }
  // want: a help page by its name, instead of the one of the page.
  async open(page, step = 0, want = null) {
    this.back ||= document.activeElement; this.page = page; this.trail = [];
    if (!this.panel) this.#build();
    this.host.append(this.panel); document.documentElement.setAttribute('data-help', '');
    await this.show(want || this.for(page, step)[0] || null);
  }
  // Follows the page when the panel is open, without taking the focus.
  async follow(page, step = 0) { if (this.isOpen && (page !== this.page || step !== this.step)) { this.page = page; this.step = step; this.trail = []; await this.show(this.for(page, step)[0] || null, { focus: false }); } }
  get isOpen() { return !!this.panel?.isConnected; }
  close() {
    this.panel?.remove(); document.documentElement.removeAttribute('data-help');
    const b = this.back; this.back = null; this.closed(); (b?.isConnected ? b : document.querySelector('main h1'))?.focus?.({ preventScroll: true });
  }
  // After a change of language: same help page, same place.
  async relang() {
    if (!this.isOpen) return;
    const body = this.panel.querySelector('.helpbody'), y = body.scrollTop, q = this.panel.querySelector('input').value, inside = this.panel.contains(document.activeElement);
    this.panel.remove(); this.#build(); this.host.append(this.panel); this.panel.querySelector('input').value = q;
    await this.show(this.id, { focus: inside }); this.panel.querySelector('.helpbody').scrollTop = y;
    if (q) await this.#search(q);
  }
  #build() {
    const { t } = this;
    this.input = el('input', { type: 'search', id: 'help-q', autocomplete: 'off', spellcheck: 'false', placeholder: t('Search in the help'), 'aria-label': t('Search in the help') });
    this.status = el('p', { class: 'helpstatus', role: 'status' });
    this.results = el('ul', { class: 'helpresults' });
    this.body = el('div', { class: 'helpbody', tabindex: 0, role: 'region', 'aria-labelledby': 'help-title' });
    let wait = 0; this.input.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(() => this.#search(this.input.value), 150); });
    this.backBtn = el('button', { type: 'button', class: 'btn plain', onclick: () => { const p = this.trail.pop(); if (p) void this.show(p, { push: false }); } }, t('Back'));
    this.panel = el('aside', { class: 'helppanel', 'aria-label': t('Help'), onkeydown: (e) => { if (e.key !== 'Escape') return; e.stopPropagation(); if (this.input.value) { this.input.value = ''; void this.#search(''); this.input.focus(); } else this.close(); } },
      el('div', { class: 'helphead' }, el('b', {}, t('Help')), el('span', { class: 'helptools' }, this.backBtn,
        el('button', { type: 'button', class: 'btn plain', onclick: () => void this.show(null) }, t('All help pages')),
        el('button', { type: 'button', class: 'btn plain', onclick: () => this.print() }, t('Print')),
        el('button', { type: 'button', class: 'btn plain', onclick: () => this.close() }, t('Close')))),
      el('form', { role: 'search', onsubmit: (e) => { e.preventDefault(); void this.#search(this.input.value); } }, this.input), this.status, this.results, this.body);
  }
  async show(id, { focus = true, push = true } = {}) {
    const { t } = this, turn = this.turn = (this.turn || 0) + 1; let d;
    this.results.replaceChildren(); this.status.textContent = '';
    try { d = await this.doc(); } catch { d = null; }
    if (turn !== this.turn) return;
    if (!d) { this.body.replaceChildren(el('p', {}, t('There is no help here.'))); return; }
    if (push && id && this.id && this.id !== id) this.trail.push(this.id);
    this.backBtn.hidden = !this.trail.length;
    const other = d.code !== this.langs.current;
    const title = el('h2', { id: 'help-title', tabindex: -1 });
    this.body.lang = tag(d.code); this.body.scrollTop = 0;
    const p = id && d.pages.get(id);
    if (p) {
      this.id = id; title.textContent = p.t;
      const text = el('div', { class: 'helptext' }, safe(p.h, (x) => void this.show(x)));
      const heads = [...text.querySelectorAll('h2')]; heads.forEach((h, i) => { const n = el('h3', { id: h.id || `help-s${i}` }, ...h.childNodes); h.replaceWith(n); heads[i] = n; });
      const toc = heads.length > 1 && el('ul', { class: 'helptoc', lang: tag(d.code) }, heads.map((h) => el('li', {}, el('a', { href: '#', onclick: (e) => { e.preventDefault(); jump(h); } }, h.textContent))));
      const see = this.for(this.page).filter((x) => x !== id && d.pages.has(x));
      this.body.replaceChildren(...[other && el('p', { class: 'helpstatus', lang: tag(this.langs.current) }, t('This help is only there in English.')), title, toc, text,
        see.length && el('p', { lang: tag(this.langs.current) }, t('See also:')), see.length && el('ul', {}, see.map((x) => el('li', {}, this.#link(x, d))))].filter(Boolean));
    } else {
      title.textContent = t('All help pages'); title.lang = tag(this.langs.current); this.id = null;
      const list = [...d.pages].sort((a, b) => a[1].t.localeCompare(b[1].t, d.code));
      this.body.replaceChildren(...[id && el('p', {}, t('There is no help here.')), title, el('ul', {}, list.map(([x]) => el('li', {}, this.#link(x, d))))].filter(Boolean));
    }
    if (focus) title.focus({ preventScroll: true });
  }
  #link(id, d) { return el('a', { href: '#', onclick: (e) => { e.preventDefault(); this.input.value = ''; void this.show(id); } }, d.pages.get(id).t); }
  async #search(q) {
    const words = fold(q).split(/\s+/).filter(Boolean).slice(0, 8); this.body.hidden = words.length > 0;
    if (!words.length) { this.results.replaceChildren(); this.status.textContent = ''; return; }
    let d; try { d = await this.doc(); } catch { d = null; } if (!d) return;
    d.text ||= new Map([...d.pages].map(([k, p]) => [k, plain(p.h)]));
    const found = [];
    for (const [k, p] of d.pages) {
      const title = fold(p.t), raw = d.text.get(k), low = fold(raw);
      if (!words.every((w) => title.includes(w) || low.includes(w))) continue;
      const at = Math.max(0, low.indexOf(words[0]));
      found.push({ k, p, raw, at, score: words.filter((w) => title.includes(w)).length * 1000 + Math.min(99, low.split(words[0]).length) });
    }
    found.sort((a, b) => b.score - a.score);
    this.status.textContent = found.length ? `${found.length}` : this.t('Nothing found.');
    this.results.lang = tag(d.code);
    this.results.replaceChildren(...found.slice(0, 30).map(({ k, p, raw, at }) => {
      const from = Math.max(0, at - 40), bit = raw.slice(from, at + 90);
      const hit = fold(raw).length === raw.length ? at - from : -1, len = words[0].length;
      return el('li', {}, el('a', { href: '#', onclick: (e) => { e.preventDefault(); this.input.value = ''; this.body.hidden = false; void this.show(k); } }, p.t),
        el('span', { class: 'snip' }, ...(hit >= 0 ? [from ? '…' : '', bit.slice(0, hit), el('mark', {}, bit.slice(hit, hit + len)), bit.slice(hit + len), '…'] : [bit])));
    }));
  }
  print() {
    const root = document.documentElement, off = () => root.removeAttribute('data-print'); root.setAttribute('data-print', 'help');
    addEventListener('afterprint', off, { once: true }); print();
  }
}
