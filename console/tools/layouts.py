#!/usr/bin/env python3
"""Writes console/web/layouts.js: what each key writes in each keyboard layout the console offers.

The tables come from xkeyboard-config through libxkbcommon (the definitions Linux uses), so nothing is typed by
hand. Windows agrees on letters, digits and punctuation; a few rarely used AltGr extras exist only on Linux.
Dead keys are written as the combining mark they add (U+0300 grave, U+0301 acute...). Run it again after
changing the list below, and commit the output:

    python3 console/tools/layouts.py
"""
import ctypes
import ctypes.util
import json
import pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "web" / "layouts.js"

# id, xkb layout, xkb variant, name shown (in the layout's own language), physical keyboard
# Physical keyboard: "ansi" (no key between left Shift and Z), "iso", "abnt" (ISO plus a key left of right Shift).
LAYOUTS = [
    ("us", "us", "", "English (US)", "ansi"),
    ("us-intl", "us", "intl", "English (US, international, dead keys)", "ansi"),
    ("gb", "gb", "", "English (UK)", "iso"),
    ("ie", "ie", "", "English (Ireland)", "iso"),
    ("dvorak", "us", "dvorak", "English (Dvorak)", "ansi"),
    ("colemak", "us", "colemak", "English (Colemak)", "ansi"),
    ("fr", "fr", "", "Français (AZERTY)", "iso"),
    ("frwin", "fr", "", "Français (AZERTY, Windows)", "iso"),
    ("fr-afnor", "fr", "afnor", "Français (AZERTY AFNOR)", "iso"),
    ("bepo", "fr", "bepo", "Français (BÉPO)", "iso"),
    ("bepo-afnor", "fr", "bepo_afnor", "Français (BÉPO AFNOR)", "iso"),
    ("ergol", "fr", "ergol", "Français (Ergo‑L)", "iso"),
    ("be", "be", "", "Belgique (AZERTY)", "iso"),
    ("ca-fr", "ca", "", "Français (Canada)", "iso"),
    ("ch-fr", "ch", "fr", "Suisse romande", "iso"),
    ("ch-de", "ch", "", "Deutsch (Schweiz)", "iso"),
    ("de", "de", "", "Deutsch", "iso"),
    ("at", "at", "", "Deutsch (Österreich)", "iso"),
    ("nl", "nl", "", "Nederlands", "iso"),
    ("es", "es", "", "Español", "iso"),
    ("latam", "latam", "", "Español (Latinoamérica)", "iso"),
    ("pt", "pt", "", "Português", "iso"),
    ("br", "br", "", "Português (Brasil, ABNT2)", "abnt"),
    ("it", "it", "", "Italiano", "iso"),
    ("se", "se", "", "Svenska", "iso"),
    ("fi", "fi", "", "Suomi", "iso"),
    ("no", "no", "", "Norsk", "iso"),
    ("dk", "dk", "", "Dansk", "iso"),
    ("is", "is", "", "Íslenska", "iso"),
    ("ee", "ee", "", "Eesti", "iso"),
    ("lv", "lv", "", "Latviešu", "iso"),
    ("lt", "lt", "", "Lietuvių", "iso"),
    ("pl", "pl", "", "Polski (programisty)", "ansi"),
    ("cz", "cz", "", "Čeština", "iso"),
    ("sk", "sk", "", "Slovenčina", "iso"),
    ("hu", "hu", "", "Magyar", "iso"),
    ("si", "si", "", "Slovenščina", "iso"),
    ("hr", "hr", "", "Hrvatski", "iso"),
    ("ro", "ro", "std", "Română", "iso"),
    ("tr", "tr", "", "Türkçe (Q)", "iso"),
    ("tr-f", "tr", "f", "Türkçe (F)", "iso"),
    ("gr", "gr", "", "Ελληνικά", "iso"),
    ("ru", "ru", "", "Русский", "iso"),
    ("ua", "ua", "", "Українська", "iso"),
    ("bg", "bg", "", "Български", "iso"),
    ("il", "il", "", "עברית", "iso"),
]

# xkb key names, by the physical key (KeyboardEvent.code) the console uses
KEYS = {
    "Backquote": "TLDE", "Minus": "AE11", "Equal": "AE12", "BracketLeft": "AD11", "BracketRight": "AD12",
    "Semicolon": "AC10", "Quote": "AC11", "Backslash": "BKSL", "IntlBackslash": "LSGT", "Comma": "AB08",
    "Period": "AB09", "Slash": "AB10", "IntlRo": "AB11",
}
for i, c in enumerate("1234567890"):
    KEYS["Digit" + c] = "AE%02d" % (i + 1)
for row, letters in (("AD", "QWERTYUIOP"), ("AC", "ASDFGHJKL"), ("AB", "ZXCVBNM")):
    for i, c in enumerate(letters):
        KEYS["Key" + c] = "%s%02d" % (row, i + 1)

DEAD = {
    "grave": "̀", "acute": "́", "circumflex": "̂", "tilde": "̃", "macron": "̄",
    "breve": "̆", "abovedot": "̇", "diaeresis": "̈", "abovering": "̊", "doubleacute": "̋",
    "caron": "̌", "cedilla": "̧", "ogonek": "̨", "belowdot": "̣", "hook": "̉",
    "horn": "̛", "stroke": "̵", "comma": "̦", "belowcomma": "̦", "iota": "ͅ",
    "psili": "̓", "dasia": "̔", "invertedbreve": "̑", "belowring": "̥", "currency": "",
    "greek": "",
}

lib = ctypes.CDLL(ctypes.util.find_library("xkbcommon"))


class RuleNames(ctypes.Structure):
    _fields_ = [(n, ctypes.c_char_p) for n in ("rules", "model", "layout", "variant", "options")]


lib.xkb_context_new.restype = ctypes.c_void_p
lib.xkb_keymap_new_from_names.restype = ctypes.c_void_p
lib.xkb_keymap_new_from_names.argtypes = [ctypes.c_void_p, ctypes.POINTER(RuleNames), ctypes.c_int]
lib.xkb_keymap_key_by_name.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
lib.xkb_keymap_key_by_name.restype = ctypes.c_uint32
lib.xkb_keymap_key_get_syms_by_level.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_uint32, ctypes.c_uint32,
                                                 ctypes.POINTER(ctypes.POINTER(ctypes.c_uint32))]
lib.xkb_keysym_to_utf32.argtypes = [ctypes.c_uint32]
lib.xkb_keysym_to_utf32.restype = ctypes.c_uint32
lib.xkb_keysym_get_name.argtypes = [ctypes.c_uint32, ctypes.c_char_p, ctypes.c_size_t]
lib.xkb_keymap_unref.argtypes = [ctypes.c_void_p]
ctx = lib.xkb_context_new(0)


def symbol(sym):
    """What one keysym writes: a character, a combining mark for a dead key, or ''."""
    if not sym:
        return ""
    buf = ctypes.create_string_buffer(64)
    lib.xkb_keysym_get_name(sym, buf, 64)
    name = buf.value.decode()
    if name.startswith("dead_"):
        return DEAD.get(name[5:].lower(), "")
    cp = lib.xkb_keysym_to_utf32(sym)
    if cp < 0x20 or cp == 0x7f or 0x80 <= cp < 0xa0 or (cp == 0x20 and name != "space"):
        return ""
    return chr(cp)


def table(layout, variant):
    names = RuleNames(b"evdev", b"pc105", layout.encode(), variant.encode(), b"")
    km = lib.xkb_keymap_new_from_names(ctx, ctypes.byref(names), 0)
    if not km:
        raise SystemExit(f"layouts.py: xkb has no layout {layout}({variant})")
    keys = {}
    for code, xname in KEYS.items():
        kc = lib.xkb_keymap_key_by_name(km, xname.encode())
        levels = []
        for level in range(4):
            arr = ctypes.POINTER(ctypes.c_uint32)()
            n = lib.xkb_keymap_key_get_syms_by_level(km, kc, 0, level, ctypes.byref(arr)) if kc else 0
            levels.append(symbol(arr[0]) if n == 1 else "")
        # Some xkb key types repeat a level they do not have: keep only what a level adds.
        if levels[2] == levels[0]:
            levels[2] = ""
        if levels[3] in (levels[1], levels[2]):
            levels[3] = ""
        while levels and not levels[-1]:
            levels.pop()
        if any(levels):
            keys[code] = levels
    lib.xkb_keymap_unref(km)
    return keys


# AltGr on Windows' French layout: only these, and no Shift+AltGr. ~ and ` are dead keys there.
WINDOWS_FRENCH_ALTGR = {
    "Digit2": "\u0303", "Digit3": "#", "Digit4": "{", "Digit5": "[", "Digit6": "|", "Digit7": "\u0300", "Digit8": "\\",
    "Digit9": "^", "Digit0": "@", "Minus": "]", "Equal": "}", "KeyE": "€", "BracketRight": "¤",
}


def windows_french(keys):
    out = {}
    for code, levels in keys.items():
        v = levels[:2]
        if code in WINDOWS_FRENCH_ALTGR:
            v = (v + [""])[:2] + [WINDOWS_FRENCH_ALTGR[code]]
        out[code] = v
    return out


def main():
    out = {}
    for lid, layout, variant, name, phys in LAYOUTS:
        keys = table(layout, variant)
        if lid == "frwin":
            keys = windows_french(keys)
        if phys == "ansi":
            keys.pop("IntlBackslash", None)
        if phys != "abnt":
            keys.pop("IntlRo", None)
        out[lid] = {"name": name, "kb": phys, "keys": keys}
        assert len(keys) >= 40, (lid, len(keys))
    body = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    OUT.write_text(
        "// Generated by console/tools/layouts.py from xkeyboard-config: do not edit.\n"
        "// id -> name, physical keyboard (ansi, iso, abnt) and key -> [alone, Shift, AltGr, Shift+AltGr];\n"
        "// a dead key is the combining mark it adds.\n"
        f"export const LAYOUTS = {body};\n",
        encoding="utf-8",
    )
    print(f"{OUT}: {len(out)} layouts, {OUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()
