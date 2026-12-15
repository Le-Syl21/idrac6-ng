// Physical keys (KeyboardEvent.code) to USB HID usages, page 7, and what the keys write
// in each layout.
import { LAYOUTS } from "./layouts.js";

export { LAYOUTS };

export const HID = {
  Enter: 0x28, Escape: 0x29, Backspace: 0x2a, Tab: 0x2b, Space: 0x2c, Minus: 0x2d, Equal: 0x2e, BracketLeft: 0x2f,
  BracketRight: 0x30, Backslash: 0x31, Semicolon: 0x33, Quote: 0x34, Backquote: 0x35, Comma: 0x36, Period: 0x37, Slash: 0x38,
  CapsLock: 0x39, PrintScreen: 0x46, ScrollLock: 0x47, Pause: 0x48, Insert: 0x49, Home: 0x4a, PageUp: 0x4b, Delete: 0x4c,
  End: 0x4d, PageDown: 0x4e, ArrowRight: 0x4f, ArrowLeft: 0x50, ArrowDown: 0x51, ArrowUp: 0x52, NumLock: 0x53,
  NumpadDivide: 0x54, NumpadMultiply: 0x55, NumpadSubtract: 0x56, NumpadAdd: 0x57, NumpadEnter: 0x58, Numpad0: 0x62,
  NumpadDecimal: 0x63, IntlBackslash: 0x64, ContextMenu: 0x65, NumpadEqual: 0x67, NumpadComma: 0x85, IntlRo: 0x87,
  KanaMode: 0x88, IntlYen: 0x89, Convert: 0x8a, NonConvert: 0x8b, Lang1: 0x90, Lang2: 0x91,
  ControlLeft: 0xe0, ShiftLeft: 0xe1, AltLeft: 0xe2, MetaLeft: 0xe3,
  ControlRight: 0xe4, ShiftRight: 0xe5, AltRight: 0xe6, MetaRight: 0xe7, OSLeft: 0xe3, OSRight: 0xe7,
};
for (let i = 0; i < 26; i++) HID["Key" + String.fromCharCode(65 + i)] = 0x04 + i;
for (let i = 1; i <= 10; i++) HID["Digit" + (i % 10)] = 0x1d + i;
for (let i = 1; i <= 9; i++) HID["Numpad" + i] = 0x58 + i;
for (let i = 1; i <= 24; i++) HID["F" + i] = i <= 12 ? 0x39 + i : 0x5b + i;

export const isModifier = (usage) => usage >= 0xe0 && usage <= 0xe7;

// The layout a page in this language most likely meets on its servers.
export const defaultLayout = (lang) => ({ fr: "fr", de: "de", es: "es" })[lang] ?? "us";
export const knownLayout = (id) => (id && Object.hasOwn(LAYOUTS, id) ? id : null);

const isMark = (c) => /^\p{M}$/u.test(c);
// What a dead key writes when followed by Space.
const SPACING = {
  "\u0300": "`", "\u0301": "´", "\u0302": "^", "\u0303": "~", "\u0304": "¯", "\u0306": "˘", "\u0307": "˙",
  "\u0308": "¨", "\u030a": "˚", "\u030b": "˝", "\u030c": "ˇ", "\u0327": "¸", "\u0328": "˛",
};

// code -> [alone, with Shift, with AltGr] as printed on the keys; a dead key shows its mark on a dotted circle.
export function legends(layout) {
  const map = {};
  for (const [code, levels] of Object.entries(LAYOUTS[layout].keys)) {
    map[code] = [0, 1, 2].map((i) => (levels[i] ? (isMark(levels[i]) ? "◌" + levels[i] : levels[i]) : ""));
  }
  return map;
}

const SHIFT = HID.ShiftLeft, ALTGR = HID.AltRight;
const LEVELS = [[], [SHIFT], [ALTGR], [SHIFT, ALTGR]];

// character -> list of strokes, a stroke being [modifiers, usage]
export function strokes(layout) {
  const keys = LAYOUTS[knownLayout(layout) ?? "us"].keys;
  const map = new Map();
  const dead = new Map();
  // Fewest modifiers first: a character on two keys is typed the easy way.
  for (let level = 0; level < 4; level++) {
    for (const [code, levels] of Object.entries(keys)) {
      const c = levels[level];
      if (!c) continue;
      const stroke = [LEVELS[level], HID[code]];
      if (isMark(c)) {
        if (!dead.has(c)) dead.set(c, stroke);
      } else if (!map.has(c)) map.set(c, [stroke]);
    }
  }
  map.set(" ", [[[], HID.Space]]);
  map.set("\n", [[[], HID.Enter]]);
  map.set("\t", [[[], HID.Tab]]);
  // A dead key, then a letter it can take; then alone, with Space.
  const plainChars = [...map.keys()];
  for (const [mark, stroke] of dead) {
    for (const c of plainChars) {
      const made = (c + mark).normalize("NFC");
      if ([...made].length === 1 && !map.has(made)) map.set(made, [stroke, ...map.get(c)]);
    }
    const alone = SPACING[mark];
    if (alone && !map.has(alone)) map.set(alone, [stroke, [[], HID.Space]]);
  }
  return map;
}

// One Enter per line end, and plain characters for what word processors put in.
export function plain(text) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-—−]/g, "-")
    .replace(/[     ]/g, " ");
}

const k = (...codes) => codes.map((c) => HID[c]);
const C = "ControlLeft", A = "AltLeft";
// [group, [[label or i18n key, usages]]]
export const MACROS = [
  ["grpSystem", [
    ["Ctrl + Alt + {kDel}", k(C, A, "Delete")],
    ["{kWin}", k("MetaLeft")],
    ["Alt + {kTab}", k(A, "Tab")],
    ["Alt + F4", k(A, "F4")],
    ["Ctrl + {kEsc}", k(C, "Escape")],
    ["Ctrl + Alt + {kBack}", k(C, A, "Backspace")],
    ["{kPrt}", k("PrintScreen")],
    ["Alt + {kPrt}", k(A, "PrintScreen")],
    ["{kPause}", k("Pause")],
  ]],
  ["grpBoot", [
    ["{mSetup}", k("F2")],
    ["{mServices}", k("F10")],
    ["{mBoot}", k("F11")],
    ["{mPxe}", k("F12")],
    ["{mIdrac}", k(C, "KeyE")],
    ["{mRaid}", k(C, "KeyR")],
  ]],
  ["grpConsoles", [1, 2, 3, 4, 5, 6, 7].map((n) => [`Ctrl + Alt + F${n}`, k(C, A, "F" + n)])],
];
