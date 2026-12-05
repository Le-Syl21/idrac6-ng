#!/usr/bin/env python3
"""import.py ROOTFS OUTDIR: language packs and help made from the firmware of the user.

ROOTFS is the extracted root file system of an iDRAC6 2.92 image. Everything in it is data: nothing is run,
links are not followed, sizes are bounded. OUTDIR gets lang/XX.json.gz, help/XX.json.gz, index.json.gz and
report.json; .json files that an earlier version left there are removed. What it writes is made of Dell's texts: it stays on the machine of the user (work/ is ignored
by git). Standard library only."""
import argparse, gzip, json, os, re, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import helpclean, resources as res  # noqa: E402

NAMES = {'en': 'English', 'fr': 'Français', 'de': 'Deutsch', 'es': 'Español', 'ja': '日本語', 'zh': '中文'}
HELP = 'usr/local/www/help'
MAX_PAGE, MAX_PAGES = 256 << 10, 400
TEMPLATE = re.compile(r'\{(\w+)\}')
DIGITS, TOKENS = re.compile(r'\d+'), re.compile(r'<[^<>]*>')
COLON = re.compile(r'\s*[:：]\s*\Z')
PRODUCT = {'ent': 'gen_iDRAC6Ent', 'exp': 'gen_iDRAC6Exp'}


def inside(root, path):
    """The path, or ValueError when it leaves the root through a link."""
    real, base = os.path.realpath(path), os.path.realpath(root)
    if os.path.commonpath([real, base]) != base:
        raise ValueError(f'outside of the root file system: {path}')
    return path


def build(spec, text):
    """The text of one entry of the map, or None."""
    if '{' not in spec:
        return text.get(spec) or None
    keys = TEMPLATE.findall(spec)
    if not all(text.get(k) for k in keys):
        return None
    return TEMPLATE.sub(lambda m: text[m[1]], spec)


def convert(label, spec, text, en, lang):
    """(translation, problem)."""
    v = build(spec, text)
    if not v:
        return None, 'missing'
    if not COLON.search(label):
        v = COLON.sub('', v)
    if re.search(r'[a-z)]\Z', label) and not re.search(r'(?:\.\.\.|…)\Z', label):
        v = re.sub(r'(?<!\.)[.。]\Z', '', v) if v.count('.') + v.count('。') == 1 else v
    ref = build(spec, en) or ''
    if len(TOKENS.findall(v)) != len(TOKENS.findall(ref)) or any(v.count(c) != ref.count(c) for c in '<>'):
        return None, 'placeholders'
    if '#' in label:
        # Digits give their place to those of the label, in the same order.
        if v.count('#') + len(DIGITS.findall(v)) != label.count('#') or (DIGITS.findall(v) != DIGITS.findall(ref)):
            return None, 'digits'
        v = DIGITS.sub('#', v)
    if lang == 'fr':
        v = re.sub(r"(?<=\w)'(?=\w)", '’', v)
    return v, None


def packs(rootfs, spec):
    raw, report = {}, {}
    for lang in res.LANGS:
        path = os.path.join(rootfs, res.DIR, f'res_{lang}.txt')
        try:
            raw[lang] = res.load(inside(rootfs, path))
        except (OSError, ValueError) as e:
            report[lang] = {'error': type(e).__name__}
    if 'en' not in raw:
        sys.exit('no readable res_en.txt: is this the root file system of the firmware?')
    en, out, table = raw['en'].text, {}, spec['map']
    for lang, r in raw.items():
        t, missing, problems = {}, [], {}
        keep = set(spec.get('keep', {}).get(lang, []))
        for label, k in table.items():
            v, why = convert(label, k, r.text, en, lang)
            if v is None:
                missing.append(label)
                problems.setdefault(why, []).append(label)
            elif lang != 'en' and label not in keep:
                t[label] = v
        missing += sorted(spec['unmapped'])
        out[lang] = {'lang': lang, 'name': NAMES[lang], 't': t, 'missing': sorted(set(missing)),
                     'product': {n: r.text[k] for n, k in PRODUCT.items() if r.text.get(k)}}
        same = {}
        for label, k in table.items():
            v = build(k, r.text)
            if v:
                same.setdefault(v, set()).add(label)
        ambiguous = sorted(sorted(s) for s in same.values() if len({(build(table[x], en) or '').lower().rstrip(':') for x in s}) > 1)
        report[lang] = {'keys': len(r.text), 'extra': sorted(set(r.text) - set(en)), 'absent': sorted(set(en) - set(r.text)),
                        'untranslated': sum(r.text.get(k) == v for k, v in en.items()), 'double_with_other_text': sorted(r.dup),
                        'lines_not_utf8': r.bad_lines, 'lines_not_key_value': r.odd,
                        'labels': len(table) - len([x for v in problems.values() for x in v]), 'problems': problems,
                        'kept_ours': len(keep), 'same_text_for_different_labels': ambiguous}
    return out, report, {lang: r.text for lang, r in raw.items()}


def help_pages(rootfs, lang, drop=()):
    base = inside(rootfs, os.path.join(rootfs, HELP, lang))
    files = sorted(f for f in os.listdir(base) if re.fullmatch(r'h_\w{1,70}\.html', f))[:MAX_PAGES]
    known = {}
    for f in files:
        if helpclean.page_id(f) not in drop:
            known.setdefault(helpclean.page_id(f), f)
    try:
        heads = helpclean.nav_heads(res.decode(res.read(os.path.join(base, 'h_common.js'), MAX_PAGE))[0])
    except (OSError, ValueError):
        heads = {}
    pages, defects, raw = {}, {}, 0
    for pid, f in known.items():
        try:
            b = res.read(os.path.join(base, f), MAX_PAGE)
            raw += len(b)
            text, bad = res.decode(b)
            title, body, d = helpclean.convert(text, heads, known)
        except (OSError, ValueError, RecursionError) as e:
            defects[pid] = [f'left out: {type(e).__name__}']
            continue
        if bad:
            d.append(f'{len(bad)} lines that are not UTF-8')
        if d:
            defects[pid] = sorted(set(d))
        if title and body:
            pages[pid] = {'t': title, 'h': body}
        else:
            defects.setdefault(pid, []).append('no content')
    return pages, defects, len(known), raw


def check_index(rootfs, want, spec, shown):
    """Compares helpmap.json with the help names that the original pages set."""
    out = {}
    for page, dell in spec.items():
        if not re.fullmatch(r'[\w-]+\.html', dell or ''):
            continue
        try:
            s = res.decode(res.read(inside(rootfs, os.path.join(rootfs, 'usr/local/www', dell))))[0]
        except (OSError, ValueError):
            continue
        s = re.sub(r'(?m)^\s*//.*$', '', s)
        ids = {helpclean.page_id(x) for x in re.findall(r"""["'](h_\w+\.html)["']""", s)}
        mine = set(want.get(page, []))
        if mine - ids:
            out[page] = {'ours_not_theirs': sorted(mine - ids)}
        if ids - mine:
            out.setdefault(page, {})['theirs_not_ours'] = sorted(x + ('' if x in shown else ' (no such help page)') for x in ids - mine)
    return out


def save(path, data, sizes):
    b = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
    z = gzip.compress(b, 9, mtime=0)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path))
    with os.fdopen(fd, 'wb') as f:
        f.write(z)
    os.chmod(tmp, 0o644)
    os.replace(tmp, path + '.gz')
    if os.path.lexists(path):
        os.unlink(path)
    sizes[path] = [len(b), len(z)]


def main(argv=None):
    ap = argparse.ArgumentParser(description='Language packs and help made from your own firmware.')
    ap.add_argument('rootfs')
    ap.add_argument('outdir', nargs='?', default=os.path.join(HERE, '..', 'work', 'langpack'))
    ap.add_argument('--labels', help='output of labels.mjs: adds the labels of the site that the map does not know, and the list of French terms')
    a = ap.parse_args(argv)
    if os.path.commonpath([os.path.realpath(a.outdir), os.path.realpath(a.rootfs)]) == os.path.realpath(a.rootfs):
        sys.exit('OUTDIR is inside ROOTFS')
    spec = json.load(open(os.path.join(HERE, 'map.json'), encoding='utf-8'))
    hmap = json.load(open(os.path.join(HERE, 'helpmap.json'), encoding='utf-8'))
    out, rep, texts = packs(a.rootfs, spec)
    for d in ('lang', 'help'):
        os.makedirs(os.path.join(a.outdir, d), exist_ok=True)
    sizes, report = {}, {'labels': {'mapped': len(spec['map']), 'unmapped': len(spec['unmapped'])}, 'resources': rep, 'help': {}}
    index = {'langs': [], 'names': {}, 'help': [], 'pages': hmap['pages'], 'titles': {}}
    shown = set()
    for lang, p in out.items():
        save(os.path.join(a.outdir, 'lang', f'{lang}.json'), p, sizes)
        index['langs'].append(lang)
        index['names'][lang] = p['name']
        try:
            pages, defects, n, raw = help_pages(a.rootfs, lang, hmap['drop'])
        except (OSError, ValueError) as e:
            report['help'][lang] = {'error': type(e).__name__}
            continue
        reach = {x for v in hmap['pages'].values() for x in v}
        report['help'][lang] = {'files': n, 'pages': len(pages), 'original_bytes': raw, 'reachable': len(reach & set(pages)),
                                'reachable_missing': sorted(reach - set(pages)), 'not_reachable': sorted(set(pages) - reach), 'defects': defects}
        if pages:
            save(os.path.join(a.outdir, 'help', f'{lang}.json'), {'lang': lang, 'pages': pages}, sizes)
            index['help'].append(lang)
            # For the search of the pages: no need to load the help for it.
            index['titles'][lang] = {k: p['t'] for k, p in pages.items()}
            shown |= set(pages)
    save(os.path.join(a.outdir, 'index.json'), index, sizes)
    if a.labels:
        lab = json.load(open(a.labels, encoding='utf-8'))
        known = {**spec['map'], **spec['unmapped']}
        report['labels']['unknown_to_the_map'] = sorted(set(lab['labels']) - set(known))
        report['labels']['no_longer_in_the_site'] = sorted(set(known) - set(lab['labels']))
        report['help']['index'] = check_index(a.rootfs, hmap['pages'], lab['pages'], shown)
        fr = texts.get('fr', {})
        keep = set(spec.get('keep', {}).get('fr', []))
        report['french'] = [{'label': k, 'ours': lab['fr'].get(k, k), 'theirs': v, 'used': 'ours' if k in keep else 'theirs'} for k, s in spec['map'].items()
                            for v in [convert(k, s, fr, texts['en'], 'fr')[0]] if v and v != lab['fr'].get(k, k)]
    report['sizes'] = {os.path.relpath(k, a.outdir): v for k, v in sizes.items()}
    with open(os.path.join(a.outdir, 'report.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    for lang in out:
        h = report['help'].get(lang, {})
        print(f"{lang}: {rep[lang]['labels']}/{len(spec['map'])} mapped labels, help {h.get('pages', 0)}/{h.get('files', 0)} pages, {h.get('reachable', 0)} from our pages")
    print('bytes, then gzip:', *[f'{k} {v[0]} {v[1]}' for k, v in report['sizes'].items()], sep='\n  ')
    return report


if __name__ == '__main__':
    main()
