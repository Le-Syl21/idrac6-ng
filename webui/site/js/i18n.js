// English texts are the keys. Digits in a key are written '#': one entry serves "SSH key 1", "SSH key 2".
import { FR } from './fr.js';
import { Langs } from './langs.js';
export const langs = new Langs('langpack/');
export const lang = () => langs.current;
const find = (k) => langs.text(k) ?? (langs.current === 'fr' ? FR[k] : undefined);
export const missing = new Set();
export function t(text) {
  if (langs.current === 'en' || !text) return text ?? '';
  if (find(text) !== undefined) return find(text);
  const m = /^(\d+): (.+)$/.exec(text); if (m) return `${m[1]}${langs.current === 'fr' ? ' ' : ''}: ${t(m[2])}`;
  const n = text.match(/\d+/g) || []; const f = find(text.replace(/\d+/g, '#'));
  if (f !== undefined) { let i = 0; return f.replace(/#/g, () => n[i++] ?? ''); }
  missing.add(text);
  return text;
}
