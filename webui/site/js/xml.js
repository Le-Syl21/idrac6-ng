// Parsing of the iDRAC's answers. They are written by hand on its side: values are not always
// escaped, control characters and empty documents happen.

export class BadAnswer extends Error {}

const parse = (t) => {
  const d = new DOMParser().parseFromString(t, 'text/xml');
  return d.getElementsByTagName('parsererror').length || !d.documentElement ? null : d;
};

const NAMED = { nbsp: 160, copy: 169, reg: 174, deg: 176, micro: 181, trade: 8482 };
const repair = (t) => t
  .replace(/&(\w+);/g, (m, n) => (/^(amp|lt|gt|quot|apos)$/.test(n) ? m : NAMED[n] ? `&#${NAMED[n]};` : `&amp;${n};`))
  .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[\da-f]{1,6});)/gi, '&amp;')
  .replace(/&#(x[\da-f]+|\d+);/gi, (m, n) => {
    const c = n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : +n;
    return c === 9 || c === 10 || c === 13 || (c >= 32 && c < 0xd800) || (c > 0xdfff && c < 0xfffe) ? m : '';
  })
  // "<System Boot>" and the like inside a value: not a tag of the API.
  .replace(/<(?!\/?[A-Za-z_][\w.-]*\s*\/?>|\?xml|!--|!\[CDATA\[)/g, '&lt;')
  .split(/(<\/?[A-Za-z_][\w.-]*\s*\/?>)/);

// "<failed>" inside a value looks like a tag: a tag without its partner is text.
function balance(list) {
  const open = [];
  list.forEach((x, i) => {
    const m = i % 2 && /^<(\/?)([\w.-]+)\s*(\/?)>$/.exec(x);
    if (!m || m[3]) return;
    if (!m[1]) { open.push([m[2], i]); return; }
    let k = open.length - 1; while (k >= 0 && open[k][0] !== m[2]) k--;
    if (k < 0) list[i] = `&lt;${x.slice(1)}`;
    else for (const [, j] of open.splice(k).slice(1)) list[j] = `&lt;${list[j].slice(1)}`;
  });
  return list.join('');
}

export function parseAnswer(text) {
  if (text.length > 4e6) throw new BadAnswer('too long');
  // eslint-disable-next-line no-control-regex
  const t = text.replace(/^﻿/, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').trim();
  if (/^<(!doctype )?html/i.test(t)) throw new BadAnswer('html');
  if (/<!DOCTYPE|<!ENTITY/i.test(t)) throw new BadAnswer('doctype');
  // Always repaired, never tried as it is: Chromium's error document has a style that the CSP reports.
  const x = balance(repair(t));
  const d = /^(<\?xml[^>]*\?>\s*)?<root\s*>[^]*<\/root\s*>$/.test(x) ? parse(x) : null;
  if (!d || d.documentElement.nodeName !== 'root') throw new BadAnswer('xml');
  return new Answer(d.documentElement);
}

// A value is the text of the first element of that name; null when there is no such element.
export class Answer {
  constructor(root) { this.root = root; }
  el(name) { return this.root.getElementsByTagName(name)[0] || null; }
  has(name) { return this.el(name) !== null; }
  get(name) {
    const e = this.el(name);
    return e ? e.textContent.replace(/^\s*\n|\s+$/g, '').replace(/\r\n?/g, '\n') : null;
  }
  // As it is, spaces included: what a form has to send back.
  raw(name) { const e = this.el(name); return e ? e.textContent : null; }
  list(list, item) {
    const e = list ? this.el(list) : this.root;
    return e ? [...e.getElementsByTagName(item)].map((x) => new Answer(x)) : [];
  }
  top() { return [...this.root.children].map((x) => x.nodeName); }
}
