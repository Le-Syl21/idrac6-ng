// On-screen keyboard: the physical keys, with the legends of a layout.
import { HID, LAYOUTS, isModifier, legends } from "./keys.js";
import { t } from "./i18n.js";

const U = 4; // grid columns per key width

const NAMES = {
  Escape: "kEsc", Backspace: "kBack", Tab: "kTab", Enter: "kEnter", CapsLock: "kCaps", ShiftLeft: "kShift", ShiftRight: "kShift",
  ControlLeft: "kCtrl", ControlRight: "kCtrl", MetaLeft: "kWin", AltLeft: "kAlt", AltRight: "kAltGr", ContextMenu: "kMenu",
  Space: "kSpace", Insert: "kIns", Delete: "kDel", Home: "kHome", End: "kEnd", PageUp: "kPgUp", PageDown: "kPgDn",
  PrintScreen: "kPrt", ScrollLock: "kScroll", Pause: "kPause",
  ArrowUp: "kUp", ArrowDown: "kDown", ArrowLeft: "kLeft", ArrowRight: "kRight",
};
const ARROWS = { ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Enter: "↵" };

const letters = (s) => [...s].map((c) => "Key" + c);

function mainRows(kb) {
  const iso = kb !== "ansi", abnt = kb === "abnt";
  return [
    ["Backquote", 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, "Minus", "Equal", ["Backspace", 2]].map((k) => (typeof k === "number" ? "Digit" + k : k)),
    [["Tab", 1.5], ...letters("QWERTYUIOP"), "BracketLeft", iso ? ["BracketRight", 1.25] : "BracketRight", iso ? ["Enter", 1.25, 2] : ["Backslash", 1.5]],
    [["CapsLock", 1.75], ...letters("ASDFGHJKL"), "Semicolon", "Quote", ...(iso ? ["Backslash"] : [["Enter", 2.25]])],
    [...(iso ? [["ShiftLeft", 1.25], "IntlBackslash"] : [["ShiftLeft", 2.25]]), ...letters("ZXCVBNM"), "Comma", "Period", "Slash",
      ...(abnt ? ["IntlRo", ["ShiftRight", 1.75]] : [["ShiftRight", 2.75]])],
    [["ControlLeft", 1.5], ["MetaLeft", 1.25], ["AltLeft", 1.25], ["Space", 6], ["AltRight", 1.5], ["ContextMenu", 1.5], ["ControlRight", 2]],
  ];
}
const FN = [...Array(12)].map((_, i) => "F" + (i + 1));
const NAV = [
  ["PrintScreen", "ScrollLock", "Pause"], ["Insert", "Home", "PageUp"], ["Delete", "End", "PageDown"],
  [null, "ArrowUp", null], ["ArrowLeft", "ArrowDown", "ArrowRight"],
];

export class Osk {
  constructor(root, input) {
    this.root = root;
    this.input = input;
    this.page = "letters";
    this.legend = "us";
  }

  build(legend = this.legend) {
    this.legend = legend;
    this.legends = legends(legend);
    const focus = document.activeElement?.dataset?.code;
    this.keys = new Map();
    const pages = el("div", "osk-pages");
    for (const p of ["letters", "functions"]) {
      const b = el("button", "");
      b.type = "button";
      b.textContent = t(p);
      b.setAttribute("aria-pressed", p === this.page);
      b.addEventListener("pointerdown", (e) => e.preventDefault());
      b.addEventListener("click", () => {
        this.page = p;
        this.build();
      });
      pages.append(b);
    }
    const fn = el("div", "osk-fn");
    fn.append(this.key("Escape"), ...FN.map((c) => this.key(c)));
    const main = el("div", "osk-main");
    mainRows(LAYOUTS[legend].kb).forEach((row, r) => {
      let col = 1;
      for (const spec of row) {
        const [code, width = 1, tall = 1] = [].concat(spec);
        const b = this.key(code);
        // Positions are classes of a constructed sheet: the page allows no inline style.
        b.classList.add(place(r + 1, tall, col, width * U));
        col += width * U;
        main.append(b);
      }
    });
    const nav = el("div", "osk-nav");
    for (const code of NAV.flat()) nav.append(code ? this.key(code) : el("span", ""));
    this.root.dataset.page = this.page;
    this.root.replaceChildren(pages, fn, main, nav);
    this.sync();
    if (focus) this.keys.get(HID[focus])?.[0]?.focus();
  }

  key(code) {
    const b = el("button", "key");
    const usage = HID[code];
    b.type = "button";
    b.dataset.code = code;
    const [low, shift, altgr] = this.legends[code] ?? [];
    if (low) {
      // A letter shows its capital only.
      if (low !== shift && low.toUpperCase() === shift) b.append(el("span", "base", shift));
      else b.append(el("span", "base", low), el("span", "up", shift));
      if (altgr) b.append(el("span", "alt", altgr));
      b.setAttribute("aria-label", [low, shift, altgr].filter(Boolean).join(" "));
    } else {
      b.append(el("span", "word", ARROWS[code] ?? (NAMES[code] ? t(NAMES[code]) : code)));
      if (NAMES[code]) b.setAttribute("aria-label", t(NAMES[code]));
    }
    const mod = isModifier(usage);
    if (mod) b.setAttribute("aria-pressed", "false");
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault(); // the server screen keeps the focus
      if (e.button) return;
      if (mod) return this.latch(usage);
      b.setPointerCapture(e.pointerId);
      this.input.key(usage, true);
    });
    const up = () => {
      if (mod || !this.input.held.has(usage)) return;
      this.input.key(usage, false);
      this.unlatch();
    };
    b.addEventListener("pointerup", up);
    b.addEventListener("pointercancel", up);
    b.addEventListener("click", (e) => {
      if (e.detail) return; // the pointer events above did it
      if (mod) this.latch(usage);
      else this.input.chord([usage]).then(() => this.unlatch());
    });
    if (!this.keys.has(usage)) this.keys.set(usage, []);
    this.keys.get(usage).push(b);
    return b;
  }

  // A modifier stays down until the next ordinary key, or until it is pressed again.
  latch(usage) {
    this.latched ??= new Set();
    const down = !this.input.held.has(usage);
    this.latched[down ? "add" : "delete"](usage);
    this.input.key(usage, down);
  }

  unlatch() {
    for (const u of this.latched ?? []) this.input.key(u, false);
    this.latched?.clear();
  }

  // Show which keys are down, wherever they were pressed.
  sync() {
    if (!this.keys) return;
    for (const [usage, buttons] of this.keys) {
      const on = this.input.held.has(usage);
      for (const b of buttons) {
        b.classList.toggle("down", on);
        if (b.hasAttribute("aria-pressed")) b.setAttribute("aria-pressed", on);
      }
    }
    const held = (a, b) => this.input.held.has(a) || this.input.held.has(b);
    this.root.classList.toggle("shifted", held(0xe1, 0xe5));
    this.root.classList.toggle("altgr", this.input.held.has(0xe6));
  }
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const sheet = new CSSStyleSheet();
document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
const placed = new Set();
function place(row, tall, col, span) {
  const name = `at-${row}-${tall}-${col}-${span}`.replace(/\./g, "_");
  if (!placed.has(name)) {
    placed.add(name);
    sheet.insertRule(`.${name}{grid-area:${row}/${col}/span ${tall}/span ${span}}`);
  }
  return name;
}
