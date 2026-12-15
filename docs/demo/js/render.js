// Draws the pages described in pages.js. No HTML is ever built from an answer: values are text nodes.
import { t } from './i18n.js';
import { F } from './fmt.js';
import { ICON } from './icons.js';
import { CUSTOM } from './custom.js';
import { CSV } from './api.js';

export function h(tag, at = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(at)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'icon') e.innerHTML = ICON[v]; // own constant, never an answer
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(9)) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}
export const ring = (big) => h('span', { class: big ? 'ring big' : 'ring', icon: 'ring' });
export const pageLink = (id, text, param) => h('a', { href: `#/${id}${param ? `/${param}` : ''}` }, text);

const STATUS = { normal: 'ok', ok: 'ok', noncritical: 'warning', 'non-critical': 'warning', warning: 'warning', critical: 'critical', failed: 'critical', nonrecoverable: 'critical' };
export const statusIcon = (value) => {
  const k = STATUS[(value || '').toLowerCase()] || 'unknown';
  return h('span', { class: 'st', role: 'img', 'aria-label': t(value || 'Unknown'), title: t(value || 'Unknown'), icon: k });
};

// text of a value
const UNITS = {
  units: (v, a) => (v && !/N\/A/.test(v) ? `${v} ${a.get('units') || ''}`.trim() : '[N/A]'),
  watts: (v, a) => (v && !/N\/A/.test(v) ? (/^\d+$/.test(v) ? F.watts(v) : `${v} ${a.get('units') || ''}`.trim()) : '[N/A]'),
  asis: (v) => F.watts(v),
  addresses: (v, a) => [a.get('v4Enabled') === '1' && a.get('v4IPAddr'), ...(a.get('v6Enabled') === '1' ? ['v6Addr', 'v6LinkLocal', 'v6SiteLocal'].map((n) => a.get(n)) : [])]
    .filter((x) => x && x !== '::').join(', '),
  domains: (v, a) => Array.from({ length: 40 }, (_, i) => a.get(`ADUserDomain${i + 1}`)).filter(Boolean).join(', '),
};
export function show(fmt, v, a) {
  if (fmt === 'icon') return statusIcon(v);
  if (typeof fmt === 'function') return String(t(fmt(v, a, t)) ?? '');
  return String((UNITS[fmt] || F[fmt] || F.text)(v, a) ?? '');
}

export const why = (set) => {
  const list = [set].flat();
  return `${t('Not possible here yet (next stage):')} ${list.join(', ')}`;
};

export const note = (text) => h('div', { class: 'inst' }, h('b', {}, t('Instructions')), h('p', {}, text));
const pairs = (o) => (Array.isArray(o) ? o : Object.entries(o || {}));

export class View {
  #n = 0;
  // drawn: element of each part of the definition of the page, for the search.
  drawn = new Map();
  #keep(o, e) { this.drawn.set(o, e); return e; }
  // form: the form of the page, when it can be changed (formview.js). Any other control is disabled.
  constructor(ctx, answer, prefix = '', sets = [], form = null) { this.sets = sets; this.form = form; this.ctx = ctx; this.a = answer; this.prefix = prefix; }
  uid(p) { return `${this.prefix}${p}${++this.#n}`; }

  control(o, id, label) {
    const raw = o.get ? this.a.get(o.get) : null;
    const key = this.form?.key(o.f ?? o.set), free = !!key && this.form.open(o.f ?? o.set);
    const base = { id, name: o.set || o.get || undefined, disabled: true, 'data-set': o.set ? [o.set].flat().join(' ') : undefined, 'data-get': o.get || undefined, 'data-f': key || undefined, 'data-d': (this.form && o.derive) || undefined,
      title: o.set && !free && !(key && !this.form.byName.get(key).lock) ? why(o.set) : undefined, 'aria-label': label };
    if (o.ctl === 'check') {
      const on = o.checked || (o.bit !== undefined ? ((+raw || 0) >> o.bit) & 1 : o.equals ? raw === o.equals : o.truthy ? !!raw && raw !== '0' : raw === '1');
      return h('input', { ...base, type: 'checkbox', checked: !!on });
    }
    if (o.ctl === 'select') {
      const opts = [...pairs(o.options).filter(([k]) => !o.only || k === raw || o.only(k, this.a)), ...(CUSTOM.options(o.extra, this.a))];
      const has = opts.some(([k]) => k.split('|').includes(raw));
      // other: a value that is none of the options (a custom role); a form may come back to it, so it stays.
      if (o.other && key) return h('select', base, h('option', { value: '', selected: !has }, t(o.other)), opts.map(([k, l]) => h('option', { value: k, selected: k.split('|').includes(raw) }, t(l))));
      return h('select', base, !has && h('option', { selected: true }, raw ? (o.other ? t(o.other) : raw) : ''),
        opts.map(([k, l]) => h('option', { value: k, selected: k.split('|').includes(raw) }, t(l))));
    }
    if (o.ctl === 'radio') {
      return h('span', { class: 'radios', role: 'radiogroup', 'aria-label': label }, pairs(o.options).map(([k, l]) =>
        h('label', {}, h('input', { ...base, id: undefined, 'aria-label': undefined, type: 'radio', name: id, value: k, checked: k.split('|').includes(raw) }), ' ', t(l))));
    }
    if (o.ctl === 'radios') {
      const on = this.a.get('pwState');
      return h('span', { class: 'radios col' }, o.options.filter(([, , need]) => on === null || String(need) === on).map(([k, l]) =>
        h('label', {}, h('input', { ...base, id: undefined, type: 'radio', name: 'radios', value: k }), ' ', t(l))));
    }
    if (o.ctl === 'area') return h('textarea', { ...base, name: undefined, rows: 3 }, o.get ? show(o.fmt, raw, this.a) : '');
    if (o.ctl === 'file') return h('input', { ...base, type: 'file' });
    const input = h('input', { ...base, type: o.ctl, value: o.fmt === 'none' ? '' : show(o.fmt, raw, this.a), maxlength: o.max, autocomplete: 'off', spellcheck: 'false' });
    if (o.ctl !== 'password' || !raw) return input;
    // Some secrets come in clear: they stay masked until asked for, and again after every drawing.
    const eye = h('button', { class: 'btn plain', type: 'button', 'aria-pressed': 'false', 'aria-controls': id, onclick: () => {
      const on = input.type === 'password'; input.type = on ? 'text' : 'password'; eye.textContent = t(on ? 'Hide' : 'Show'); eye.setAttribute('aria-pressed', on);
    } }, t('Show'));
    return [input, ' ', eye];
  }

  visible(o) {
    if (o.right && !this.ctx.can(o.right)) return false;
    return !o.show || !!o.show(this.a);
  }

  value(o) {
    if (o.text !== undefined) return t(o.text);
    const s = show(o.fmt, o.get ? this.a.get(o.get) : null, this.a);
    return o.to ? pageLink(o.to, s) : s;
  }

  rows(rows) {
    const out = [];
    for (const o of rows) {
      if (o.head) { out.push(this.#keep(o, h('tr', { class: 'group' }, h('th', { colspan: 2, scope: 'colgroup' }, t(o.head))))); continue; }
      if (!this.visible(o)) continue;
      if (o.custom) { const r = CUSTOM[o.custom](this, o); if (r) out.push(this.#keep(o, r)); continue; }
      const label = (o.pre && typeof o.pre === 'string' ? `${o.pre} ` : '') + t(o.label || '');
      if (o.ctl === 'radios') { out.push(this.#keep(o, h('tr', {}, h('td', { colspan: 2 }, this.control(o))))); continue; }
      const id = this.uid('f');
      const isCtl = !!o.ctl && o.ctl !== 'radio';
      out.push(this.#keep(o, h('tr', {}, h('th', { scope: 'row' }, isCtl ? h('label', { for: id }, label) : label, o.hint && h('small', {}, ` (${t(o.hint)})`)),
        h('td', { 'data-get': o.get || undefined }, o.ctl ? this.control(o, id, o.ctl === 'radio' ? label : undefined) : this.value(o), o.unit && ` ${t(o.unit)}`,
          o.ctl && o.to && [' ', pageLink(o.to, t('Configure'))]))));
    }
    return h('table', { class: 'kv' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('Attribute')), h('th', { scope: 'col' }, t('Value')))), h('tbody', {}, out));
  }

  table(heads, lines, empty, o = {}) {
    const body = lines.length ? lines.map((l) => h('tr', { class: l.cls }, l.map((x, i) => h(i === 0 && o.rowHead ? 'th' : 'td', { scope: i === 0 && o.rowHead ? 'row' : null, 'data-l': heads[i]?.text ?? heads[i] ?? '' }, x))))
      : [h('tr', {}, h('td', { colspan: heads.length, class: 'empty' }, t(empty || 'No data.')))];
    return h('div', { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': o.label || t('Table') }, h('table', { class: 'grid' },
      h('thead', {}, h('tr', {}, heads.map((x) => (x instanceof Node ? x : h('th', { scope: 'col' }, x))))), h('tbody', {}, body)));
  }

  list(sec) {
    const items = this.a.list(sec.list, sec.item);
    const draw = (order, desc, focus) => {
      const rows = items.map((e, i) => ({ e, i }));
      if (order !== null) {
        const key = (x) => x.e.get(sec.cols[order][3] || sec.cols[order][1]) || '';
        rows.sort((p, q) => (key(p).localeCompare(key(q), undefined, { numeric: true }) || p.i - q.i) * (desc ? -1 : 1));
      }
      const heads = sec.cols.map(([l], i) => (sec.sort ? h('th', { scope: 'col', 'aria-sort': order === i ? (desc ? 'descending' : 'ascending') : 'none' },
        h('button', { class: 'sort', type: 'button', onclick: () => redraw(i, order === i && !desc) }, t(l))) : t(l)));
      const tab = this.table(heads, rows.map(({ e }) => sec.cols.map(([, n, f]) => (f === 'kill'
        ? this.kill(e, n) : f === 'icon'
          ? statusIcon(e.get(n)) : show(f, e.get(n), e)))), sec.empty, { label: t(sec.title) });
      if (focus !== undefined) queueMicrotask(() => tab.querySelectorAll('button.sort')[focus]?.focus());
      return tab;
    };
    let cur; const redraw = (i, desc) => { const n = draw(i, desc, i); cur.replaceWith(n); cur = n; };
    cur = draw(null, false); return cur;
  }

  // A session that the iDRAC says can be ended: a button where the form has the action, N/A otherwise, as the original page.
  kill(e, n) {
    const id = e.get('sessionId');
    if (e.get(n) !== '1' || !/^\d{1,10}$/.test(id || '')) return t('N/A');
    if (this.form?.def.actions?.kill) return this.form.actButton('kill', t('Terminate'), () => this.ctx.act('kill', id), id);
    return h('button', { class: 'btn', type: 'button', disabled: true, title: why('killSession'), 'data-set': 'killSession' }, t('Terminate'));
  }

  // A button of an action of the form, or a disabled one.
  actOr(o, cls) {
    if (this.form && o.act && this.form.def.actions?.[o.act]) return this.form.actButton(o.act, t(o.label), () => this.ctx.act(o.act, o.arg), o.arg, cls);
    return null;
  }

  grid(sec) {
    const tab = this.table(sec.grid.map((x) => t(x)), sec.lines.map((l) => l.map((o) => (o.text !== undefined ? t(o.text)
      : o.button ? this.actOr(o) || h('button', { class: 'btn', type: 'button', disabled: true, title: why(o.set), 'data-set': o.set }, t(o.label))
        : o.ctl ? this.control(o, this.uid('g'), t(o.label)) : this.value(o)))), null, { label: t(sec.title || ''), rowHead: true });
    tab.querySelectorAll('tbody tr').forEach((e, i) => sec.lines[i].forEach((o) => this.#keep(o, e)));
    return tab;
  }

  buttons(list, scope) {
    const out = h('div', { class: 'buttons' });
    for (const b of list) {
      if (!this.visible(b)) continue;
      const n = out.childNodes.length;
      if (b.to) out.append(h('a', { class: b.plain ? 'btn plain' : 'btn', href: this.ctx.href(b.to) }, t(b.label)));
      else if (b.csv) out.append(h('a', { class: 'btn', href: CSV[b.csv], download: `${b.csv}.csv`, onclick: (e) => { if (this.ctx.busy()) e.preventDefault(); } }, t(b.label)));
      else if (b.next) out.append(h('button', { class: 'btn main', type: 'button', onclick: () => { const c = scope().querySelector('input[name=choice]:checked'); if (c) location.hash = this.ctx.href(c.value); } }, t(b.label)));
      else if (b.read) {
        // Found again when it is needed: a change of language moves the old box to the new page.
        const name = `read-${b.read[0]}`, box = h('div', { 'data-keep': name });
        out.append(h('button', { class: 'btn plain', type: 'button', onclick: async () => {
          const a = await this.ctx.read(b.read); if (!a) return;
          (document.querySelector(`[data-keep="${name}"]`) || box).replaceChildren(this.table([t('Attribute'), t('Value')], b.read.map((n) => [n, a.get(n) ?? t('No answer')]), null, { rowHead: true }));
        } }, t(b.label)), h('div', { role: 'status' }, box));
      } else if (this.form && (b.label === 'Apply' || b.apply)) out.append(...(this.form.bar(b.label) || []));
      else if (this.form && b.act && this.form.def.actions?.[b.act]) out.append(this.actOr(b));
      else out.append(h('button', { class: 'btn', type: 'button', disabled: true, title: why(b.set), 'data-set': [b.set].flat().join(' ') }, t(b.label)));
      if (out.childNodes[n]) this.#keep(b, out.childNodes[n]);
    }
    return out;
  }

  links(list) {
    return h('ul', { class: 'links' }, list.filter((l) => this.visible(l)).map((l) => h('li', {}, this.#keep(l, this.link(l)))));
  }
  link(l) {
    if (l.to) return h('a', { href: this.ctx.href(l.to) }, t(l.label));
    const b = this.actOr(l, 'lnk'); if (b) return b;
    return h('a', { role: 'link', 'aria-disabled': 'true', class: 'off', title: why(l.set), 'data-set': l.set }, t(l.label));
  }

  // The shape of a section before its values: own titles and labels, the rows that its tables will have.
  skeleton(sec) {
    if (sec.panels) return h('div', { class: 'panels' }, sec.panels.map((p) => h('div', { class: 'panel' }, this.skeleton(p))));
    const sk = (n = 0) => h('span', { class: `sk w${n % 4}` }); const box = h('section', {});
    if (sec.title) box.append(h('div', { class: 'sh' }, h('h2', {}, t(sec.title))));
    if (sec.note) box.append(note(t(sec.note)));
    if (sec.list && sec.cols) box.append(this.table(sec.cols.map(([l]) => t(l)), [0, 1, 2, 3].map((n) => sec.cols.map((x, i) => sk(n + i)))));
    else if (sec.custom) box.append(h('div', { class: sec.custom === 'redundancy' ? 'skbox low' : 'skbox' }, sec.title ? null : ring(true)));
    if (sec.pre) box.append(h('pre', {}, sk(1)));
    if (sec.rows?.length) box.append(h('table', { class: 'kv' }, h('thead', {}, h('tr', {}, h('th', {}, t('Attribute')), h('th', {}, t('Value')))),
      h('tbody', {}, sec.rows.map((o, n) => (o.head ? h('tr', { class: 'group' }, h('th', { colspan: 2 }, t(o.head)))
        : o.show ? null : h('tr', {}, o.ctl === 'radios' ? h('td', { colspan: 2 }, sk(n)) : [h('th', {}, (typeof o.pre === 'string' ? `${o.pre} ` : '') + t(o.label || '')), h('td', { class: o.ctl ? 'fld' : null }, sk(n))]))))));
    if (sec.grid) box.append(this.table(sec.grid.map((x) => t(x)), sec.lines.map((l, n) => l.map((o, i) => (o.text !== undefined ? t(o.text) : sk(n + i))))));
    if (sec.links) box.append(this.links(sec.links.map((l) => ({ ...l, right: 0 }))));
    return box;
  }

  section(sec) {
    if (!this.visible(sec)) return null;
    if (sec.panels) return h('div', { class: 'panels' }, sec.panels.map((p) => this.section(p)).map((e) => h('div', { class: 'panel' }, e)));
    const box = this.#keep(sec, h('section', { id: sec.id ? `s-${sec.id}` : null, tabindex: sec.id ? -1 : null }));
    if (sec.title) box.append(h('div', { class: 'sh' }, h('h2', {}, t(sec.title)), sec.options && this.links(sec.options)));
    if (sec.note) box.append(note(t(sec.note)));
    if (sec.custom) { const c = CUSTOM[sec.custom](this, sec); if (c) box.append(...[c].flat().filter(Boolean)); }
    else if (sec.list) box.append(this.list(sec));
    if (sec.pre) box.append(h('pre', { tabindex: 0 }, show(sec.fmt, this.a.get(sec.pre), this.a) || t('None')));
    if (sec.rows?.length) box.append(this.rows(sec.rows));
    if (sec.grid) box.append(this.grid(sec));
    if (sec.choice) box.append(h('div', { class: 'choice', role: 'radiogroup', 'aria-label': t(sec.title) }, sec.choice.map((o) => this.#keep(o, h('label', {}, h('input', { type: 'radio', name: 'choice', value: o.to }), ' ', t(o.label))))));
    if (sec.text) box.append(h('p', {}, t(sec.text)));
    if (sec.links) box.append(this.links(sec.links));
    if (sec.foot) box.append(h('p', { class: 'foot' }, t(sec.foot)));
    if (sec.buttons) box.append(this.buttons(sec.buttons, () => box.parentElement));
    return box;
  }
}
