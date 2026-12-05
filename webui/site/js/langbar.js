// Where the language is chosen: a drop-down list, every language under its own name, and "Automatic (browser)"
// first. The same in the header and on the login page.
const el = (tag, at = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(at)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== null && v !== false) e.setAttribute(k, v);
  e.append(...kids.filter((x) => x !== null && x !== undefined && x !== false)); return e;
};

// langs: a Langs. names: { en: 'English', ... }. t: texts. choose(choice): called with a code or 'auto'.
export function langBar({ langs, names, tag, t, choose }) {
  const items = [['auto', t('Automatic (browser)'), null], ...langs.available.map((c) => [c, names[c], tag(c)])];
  const sel = el('select', { class: 'langsel', 'aria-label': t('Language'), title: `${t('Language')}: ${names[langs.current]}`, lang: tag(langs.current),
    onchange: () => choose(sel.value) }, ...items.map(([c, name, l]) => el('option', { value: c, lang: l, selected: langs.choice === c ? '' : null }, name)));
  return el('span', { class: 'langbar' }, sel);
}

// Draws again without losing anything: what is typed, checked, chosen, unfolded, scrolled and focused is put back.
// The page keeps its shape from one language to another, so the place of an element says which one it is.
// Elements with data-keep="name" are moved as they are (free output, live pictures).
export function keepState(root, redraw) {
  const FIELDS = 'input,select:not(.langsel),textarea,details', FOCUS = 'a,button,input,select,textarea,summary,[tabindex]';
  const scrollers = () => [...root.querySelectorAll('.scroll,.tabs,.subtabs,.helpbody')];
  const all = (q) => [...root.querySelectorAll(q)];
  const before = all(FIELDS).map((e) => ({ e, v: e.value, c: e.checked, o: e.open, i: e.selectedIndex, ty: e.type }));
  const act = document.activeElement, bar = act?.classList?.contains('langsel');
  const at = root.contains(act) ? all(FOCUS).indexOf(act) : -1, sel = act && 'selectionStart' in act && act.type !== 'password' ? [act.selectionStart, act.selectionEnd] : null;
  const x = scrollX, y = scrollY, sc = scrollers().map((e) => [e.scrollLeft, e.scrollTop]);
  const kept = new Map(all('[data-keep]').map((e) => [e.dataset.keep, e]));
  const shape = before.map((b) => b.ty).join();
  redraw();
  for (const e of all('[data-keep]')) { const old = kept.get(e.dataset.keep); if (old && old !== e) e.replaceWith(old); }
  const now = all(FIELDS);
  if (now.map((e) => e.type).join() === shape) now.forEach((e, i) => {
    const b = before[i];
    if (e === b.e) return;
    if (e.localName === 'details') e.open = b.o;
    else if (b.ty === 'file') { if (b.e.files?.length) e.files = b.e.files; }
    else if (b.ty === 'checkbox' || b.ty === 'radio') e.checked = b.c;
    else if (e.localName === 'select') e.selectedIndex = b.i;
    else e.value = b.v;
  });
  scrollers().forEach((e, i) => { if (sc[i]) [e.scrollLeft, e.scrollTop] = sc[i]; });
  // The list of languages may have one language more: it gets the focus back by its class, the others by place.
  const g = bar ? root.querySelector('.langsel') : at >= 0 ? all(FOCUS)[at] : null;
  g?.focus({ preventScroll: true });
  if (sel && g?.setSelectionRange) try { g.setSelectionRange(...sel); } catch { /* not a text */ }
  scrollTo(x, y);
}
