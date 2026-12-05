// Physical keys (KeyboardEvent.code) to USB HID usages, page 7, and what the keys write
// in each layout.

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

// Rows of keys, and what they write alone, with Shift, with AltGr. A space means nothing.
const ROWS = [
  ["Backquote", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal"],
  ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight"],
  ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote", "Backslash"],
  ["IntlBackslash", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash"],
];
const WRITES = {
  us: [
    ["`1234567890-=", "~!@#$%^&*()_+", ""],
    ["qwertyuiop[]", "QWERTYUIOP{}", ""],
    ["asdfghjkl;'\\", "ASDFGHJKL:\"|", ""],
    [" zxcvbnm,./", " ZXCVBNM<>?", ""],
  ],
  fr: [
    ["²&é\"'(-è_çà)=", " 1234567890°+", "  ~#{[|`\\^@]}"],
    ["azertyuiop^$", "AZERTYUIOP¨£", "  €        ¤"],
    ["qsdfghjklmù*", "QSDFGHJKLM%µ", ""],
    ["<wxcvbn,;:!", ">WXCVBN?./§", ""],
  ],
};

// code -> [alone, with Shift, with AltGr]
export const LEGENDS = {};
for (const [name, rows] of Object.entries(WRITES)) {
  const map = (LEGENDS[name] = {});
  rows.forEach((levels, r) =>
    ROWS[r].forEach((code, i) => {
      map[code] = levels.map((l) => (l[i] && l[i] !== " " ? l[i] : ""));
    }),
  );
}

const SHIFT = HID.ShiftLeft, ALTGR = HID.AltRight;

// character -> list of strokes, a stroke being [modifiers, usage]
export function strokes(layout) {
  const base = layout === "us" ? "us" : "fr";
  const map = new Map();
  for (const [code, levels] of Object.entries(LEGENDS[base])) {
    levels.forEach((c, i) => {
      if (c && !map.has(c)) map.set(c, [[[[], [SHIFT], [ALTGR]][i], HID[code]]]);
    });
  }
  map.set(" ", [[[], HID.Space]]);
  map.set("\n", [[[], HID.Enter]]);
  map.set("\t", [[[], HID.Tab]]);
  if (base === "fr") {
    const space = [[], HID.Space];
    const circumflex = [[], HID.BracketLeft], diaeresis = [[SHIFT], HID.BracketLeft];
    // The dead keys alone; ^ has a live key with AltGr, found after the dead one.
    map.set("^", [[[ALTGR], HID.Digit9]]);
    map.set("¨", [diaeresis, space]);
    for (const [vowels, accents, dead] of [["aeiou", "âêîôû", circumflex], ["AEIOU", "ÂÊÎÔÛ", circumflex], ["aeiouy", "äëïöüÿ", diaeresis], ["AEIOU", "ÄËÏÖÜ", diaeresis]]) {
      [...vowels].forEach((v, i) => map.set(accents[i], [dead, ...map.get(v)]));
    }
    // Windows treats these two as dead keys.
    if (layout === "frwin") for (const c of "~`") map.set(c, [...map.get(c), space]);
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
