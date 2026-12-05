// The form of the page that is drawn: which controls can be used, what was changed, what is wrong.
import { FORMS, fieldsOf, baseOf, missing, validate, build, rightOf } from './forms.js';
import { t } from './i18n.js';
import { h, ring } from './render.js';

export const hasForm = (id) => Object.hasOwn(FORMS, id);

export class Form {
  // env: { can(bit), amea, get, param }. edits: values typed before the page was drawn again.
  constructor(id, a, env, { edits = null, busy = false, stale = false, outcome = null, save, touched } = {}) {
    this.id = id; this.def = FORMS[id]; this.a = a; this.busy = busy; this.stale = stale; this.outcome = outcome; this.save = save; this.touched = touched;
    this.fields = fieldsOf(id, a, env); this.byName = new Map(this.fields.map((q) => [q.n, q]));
    this.base = baseOf(this.fields, a); this.now = { ...this.base, ...edits };
    // What the checks of forms.js may look at: the values that were read, the whole answer.
    // file: the file chosen in a file field (an upload), never kept between drawings.
    this.env = { ...env, base: this.base, a, file: (k) => this.els.get(k)?.[0]?.files?.[0] || null }; this.shown = new Set(); this.els = new Map(); this.errs = new Map();
    this.right = this.may(rightOf(this.def)); this.hidden = !this.right || !!this.def.hide?.(env);
  }
  // A privilege bit of the user; 0: none needed. Without a list of rights (Dell's pages opened the session), the iDRAC decides.
  may(bit) { return !bit || !this.env.can || this.env.can(bit) !== false; }
  key(set) { return typeof set === 'string' && this.byName.has(set) && !this.byName.get(set).hidden ? set : null; }
  open(set) { const k = this.key(set); return !!k && this.right && !this.byName.get(k).lock; }

  // The controls that the page has drawn, by their data-f.
  attach(root) {
    this.root = root;
    for (const e of root.querySelectorAll('[data-f]')) {
      const k = e.dataset.f; if (!this.els.has(k)) this.els.set(k, []);
      this.els.get(k).push(e);
      // Where nothing can be changed the page keeps what it draws.
      if (this.byName.get(k).lock) { e.disabled = true; continue; }
      this.#put(e, this.now[k]);
      e.addEventListener('input', () => this.#edit(k)); e.addEventListener('change', () => this.#edit(k, true));
    }
    const d = this.def.derive;
    if (d) for (const e of root.querySelectorAll('[data-d]')) {
      e.disabled = false; e.removeAttribute('title');
      e.addEventListener('input', () => { if (!/^\d{1,9}$/.test(e.value)) return; this.now[d.of] = String(d[e.dataset.d].to(+e.value, this.env)); this.els.get(d.of)?.forEach((x) => this.#put(x, this.now[d.of])); this.#derive(e); this.#edit(d.of); });
    }
    this.#derive(); this.refresh();
  }
  #put(e, val) {
    if (e.type === 'file') return;
    if (e.type === 'checkbox') e.checked = val === '1';
    else if (e.type === 'radio') e.checked = e.value === val;
    else if (val !== null && e.value !== val) e.value = val;
  }
  #derive(but) {
    const d = this.def.derive; if (!d) return;
    const w = this.now[d.of]; for (const e of this.root.querySelectorAll('[data-d]')) if (e !== but) e.value = /^\d+$/.test(w || '') ? String(d[e.dataset.d].from(+w, this.env)) : '';
  }
  #edit(k, done) {
    const all = this.els.get(k), e = all[0];
    this.now[k] = e.type === 'checkbox' ? (e.checked ? '1' : '0') : e.type === 'radio' ? all.find((x) => x.checked)?.value ?? '' : e.value;
    if (this.def.edit) { this.def.edit(this.now, k, this.env); for (const [n, l] of this.els) if (n !== k) l.forEach((x) => this.#put(x, this.now[n])); }
    if (this.outcome && this.outcome.kind !== 'busy') { this.outcome = null; this.touched(); this.#say(); }
    if (done) this.shown.add(k);
    if (this.def.derive?.of === k) this.#derive(document.activeElement?.dataset?.d ? document.activeElement : undefined);
    this.refresh();
  }
  values() { const v = { ...this.now }; for (const q of this.fields) if (q.lock || q.hidden) v[q.n] = this.base[q.n]; this.def.fix?.(v, this.env); return v; }
  edits() { const out = {}; for (const [k, x] of Object.entries(this.now)) if (x !== this.base[k] && this.byName.has(k) && this.byName.get(k).kind !== 'file') out[k] = x; return out; }
  get changed() { const v = this.values(); return Object.keys(this.base).some((k) => !this.byName.get(k).lock && v[k] !== this.base[k]); }
  missing() { return missing(this.fields, this.values(), this.env); }
  query() { return build(this.id, this.fields, this.values(), this.env); }
  asks() { return (this.def.confirm?.(this.values(), this.base) || []).filter(Boolean); }

  refresh() {
    if (!this.root) return;
    const v = this.values(), off = new Set(this.def.off?.(v, this.env) || []), all = !this.right || this.hidden || this.busy || this.def.block?.(v, this.env);
    const bad = validate(this.id, this.fields, v, this.env);
    for (const [k, list] of this.els) {
      if (this.byName.get(k).lock) continue;
      for (const e of list) { e.disabled = !!(all || off.has(k) || this.byName.get(k).fixed || e.dataset.never !== undefined); if (v[k] !== this.now[k]) this.#put(e, v[k]); }
      this.#error(k, list, this.shown.has(k) && bad[k]);
    }
    if (this.def.derive) for (const e of this.root.querySelectorAll('[data-d]')) e.disabled = !!(all || off.has(this.def.derive.of));
    if (this.apply) this.apply.disabled = !!(all || this.stale || this.loading || !(this.changed || this.def.always));
    // An action has its own privilege; it is off while anything is sent, or while the page is not all read.
    for (const { b, name, arg } of (this.acts || new Map()).values()) {
      const a = this.def.actions[name];
      b.disabled = !!(!this.may(rightOf(this.def, a)) || this.busy || this.stale || this.loading || (!a.own && this.def.block?.(v, this.env)) || a.off?.(v, this.base, arg, this.env));
    }
    return bad;
  }
  #error(k, list, text) {
    let p = this.errs.get(k);
    if (!text) { p?.remove(); this.errs.delete(k); for (const e of list) { e.removeAttribute('aria-invalid'); e.removeAttribute('aria-describedby'); } return; }
    if (!p) { p = h('p', { class: 'fielderr', id: `err-${k.replace(/\W/g, '-')}` }); const at = list[0].closest('td') || list[0].parentElement; at.append(p); this.errs.set(k, p); }
    p.textContent = t(text);
    for (const e of list) { e.setAttribute('aria-invalid', 'true'); e.setAttribute('aria-describedby', p.id); }
  }
  // Everything is checked and shown; the first wrong field gets the focus.
  check() {
    for (const k of this.els.keys()) this.shown.add(k);
    const bad = this.refresh(), first = Object.keys(bad).find((k) => this.els.has(k)) ?? Object.keys(bad)[0];
    const msg = this.def.whole?.(this.values(), this.env);
    this.unseen = [...Object.entries(bad).filter(([k]) => !this.els.has(k)), ...(msg ? [[null, msg]] : [])];
    if (first) this.els.get(first)?.[0]?.focus();
    return !first && !msg;
  }
  // Next on a wizard: the fields of this step, then the check of the original page for it.
  checkStep(step) {
    for (const k of this.els.keys()) this.shown.add(k);
    const bad = this.refresh(), first = Object.keys(bad).find((k) => this.els.has(k));
    if (first) { this.els.get(first)[0].focus(); return false; }
    const msg = this.def.step?.(step, this.values(), this.env, this.base);
    if (msg) { this.outcome = { kind: 'err', say: () => t(msg) }; this.tell(this.outcome); return false; }
    return true;
  }

  // Apply, and what came of it.
  bar(label = 'Apply') {
    if (this.hidden) return null;
    this.apply = h('button', { class: 'btn main', type: 'button', 'data-apply': true, disabled: true, onclick: () => this.save() }, t(label));
    // A message that appears when the field is left would move the button away from under the pointer.
    this.apply.addEventListener('mousedown', (e) => e.preventDefault());
    this.said = h('div', { class: 'outcome', id: 'outcome', tabindex: -1 });
    this.#say();
    return [this.apply, this.said];
  }
  #say() {
    const o = this.outcome; if (!this.said) return;
    this.said.className = `outcome ${o ? o.kind : ''}`; this.said.replaceChildren(...(o ? [o.kind === 'busy' && ring(), ...[o.say()].flat()].filter(Boolean) : []));
  }
  // A button of an action (forms.js actions): its own request, the outcome shown like Apply's.
  // arg: the line of the button, for actions that are on every line (a session, a destination, a partition).
  actButton(name, label, run, arg, cls = 'btn') {
    const b = h('button', { class: cls, type: 'button', 'data-act': name, 'data-arg': arg, disabled: true, onclick: run }, label);
    (this.acts ||= new Map()).set(arg === undefined ? name : `${name}#${arg}`, { b, name, arg });
    if (this.root) this.refresh();
    return b;
  }
  tell(outcome) {
    if (!this.said && (this.acts?.size || (outcome && this.root))) {
      // Next to the button that was used: in a table, under the table. The button may be gone (a session that was ended).
      const b = this.acts?.get(outcome?.at)?.b || (this.acts?.size ? [...this.acts.values()].at(-1).b : null), at = b ? b.closest('.scroll, ul, .buttons') || b.parentElement : null;
      this.said = h('div', { class: 'outcome', id: 'outcome', tabindex: -1 });
      if (at) at.after(this.said); else (this.root.querySelector('section:last-of-type') || this.root).append(this.said);
    }
    this.outcome = outcome; this.busy = outcome?.kind === 'busy'; if (!this.said) return; this.#say(); this.refresh(); if (outcome) this.said.focus({ preventScroll: false }); }
}

// One question, Cancel first and by default.
export function ask(texts) {
  return new Promise((done) => {
    const end = (x) => { if (d.open) d.close(); d.remove(); from?.isConnected && from.focus({ preventScroll: true }); done(x); };
    const from = document.activeElement, no = h('button', { class: 'btn grey', type: 'button', autofocus: true, onclick: () => end(false) }, t('Cancel'));
    const d = h('dialog', { class: 'ask', 'aria-labelledby': 'ask-title', oncancel: (e) => { e.preventDefault(); end(false); } }, h('h2', { id: 'ask-title' }, t('Apply these changes?')),
      texts.map((x) => h('p', {}, t(x))), h('div', { class: 'buttons' }, no, h('button', { class: 'btn', type: 'button', 'data-yes': true, onclick: () => end(true) }, t('Apply'))));
    document.getElementById('app').append(d); d.showModal(); no.focus();
  });
}
