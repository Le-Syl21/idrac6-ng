// Language packs made by langpack/import.py from the firmware of the user: choice of the language, loading.
// No request goes to /data: packs are static files.
export const OWN = { en: 'English', fr: 'Français' }; // always there, without any pack
export const NAMES = { en: 'English', fr: 'Français', de: 'Deutsch', es: 'Español', ja: '日本語', zh: '中文' };
export const ORDER = Object.keys(NAMES);
// Value of the lang attribute: the Chinese texts are in simplified characters.
export const tag = (code) => (code === 'zh' ? 'zh-Hans' : code);

// As the original server: the languages of the browser in order, by their first part. zh-TW gets zh too, the only
// Chinese there is.
export function pick(available, wanted = navigator.languages || [navigator.language]) {
  for (const w of wanted) { const c = String(w).toLowerCase().split(/[-_]/)[0]; if (available.includes(c)) return c; }
  return 'en';
}

// Packs and help are only there as .gz: the server sends them as they are, the browser unpacks them. Without
// DecompressionStream nothing is asked: English, our own French, and no help.
export async function fetchJson(url, max = 4 << 20) {
  const get = async (u) => { const r = await fetch(u, { credentials: 'same-origin' }); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };
  let b = typeof DecompressionStream === 'function' ? await get(`${url}.gz`) : null;
  if (!b) throw new Error('no file');
  if (b[0] === 0x1f && b[1] === 0x8b) {
    const rd = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(); const parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > max) { void rd.cancel(); throw new Error('too large'); } parts.push(value); }
    b = new Uint8Array(await new Blob(parts).arrayBuffer());
  }
  if (b.length > max) throw new Error('no file');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b));
}

export class Langs {
  constructor(base = 'langpack/', { storage, key = 'lang' } = {}) {
    this.base = base; this.key = key; this.storage = null; this.packs = new Map(); this.index = null;
    this.available = Object.keys(OWN); this.choice = 'auto'; this.current = 'en';
    try { this.storage = storage || localStorage; this.choice = this.storage.getItem(key) || 'auto'; } catch { /* no storage */ }
  }
  // Reads the index, checks every pack that it names, keeps them in memory: a later switch asks nothing.
  async init() {
    const langs = new Set(Object.keys(OWN));
    try { const x = await fetchJson(`${this.base}index.json`); if (x && Array.isArray(x.langs)) this.index = x; } catch { /* no packs: English and French */ }
    const want = (this.index?.langs || []).filter((c) => ORDER.includes(c));
    // The wanted one first, the others after the page is there (all()).
    this.listed = [...langs, ...want.filter((c) => !langs.has(c))];
    const first = this.resolve(this.listed);
    await this.load(first);
    this.available = ORDER.filter((c) => langs.has(c));
    if (this.packs.has(first) && !langs.has(first)) this.available = ORDER.filter((c) => langs.has(c) || c === first);
    this.current = this.available.includes(first) ? first : this.resolve(this.available);
    return this.current;
  }
  async all(changed) {
    for (const c of this.listed) {
      await this.load(c);
      if (this.packs.has(c) && !this.available.includes(c)) { this.available = ORDER.filter((x) => this.available.includes(x) || x === c); changed?.(); }
    }
  }
  async load(code) {
    if (this.packs.has(code) || code === 'en' || !this.index?.langs.includes(code)) return;
    try {
      const p = await fetchJson(`${this.base}lang/${code}.json`); const m = new Map();
      for (const [k, v] of Object.entries(p.t || {})) if (typeof v === 'string' && v.length < 4000) m.set(k, v);
      if (p.lang !== code || !m.size) return;
      // French has its own texts in js/fr.js, built in; the other languages have theirs in js/own/.
      if (code !== 'fr') try { for (const [k, v] of Object.entries((await import(`./own/${code}.js`)).OWN)) if (!m.has(k)) m.set(k, v); } catch { /* English for those */ }
      this.packs.set(code, m);
    } catch { /* the language is not offered */ }
  }
  resolve(list) { return this.choice !== 'auto' && list.includes(this.choice) ? this.choice : pick(list); }
  choose(choice) {
    this.choice = choice === 'auto' || this.available.includes(choice) ? choice : 'auto';
    try { this.storage.setItem(this.key, this.choice); } catch { /* not remembered */ }
    this.current = this.resolve(this.available);
    document.documentElement.lang = tag(this.current);
    return this.current;
  }
  text(label) { return this.packs.get(this.current)?.get(label); }
}
